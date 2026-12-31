const { isDeepStrictEqual } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");

const DEPENDABOT_ID = 49699333;
const WEB_FLOW_ID = 19864447;

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

module.exports = async function merge({ github, context, core, policy, sleep = delay }) {
  const { comment, issue, repository, sender, action } = context.payload;
  const { baseBranch, requiredWorkflows } = policy;
  const repo = context.repo;
  const repoId = repository?.id;
  const match = /^\/dependabot-merge ([0-9a-f]{40})$/.exec(comment?.body ?? "");
  requireCondition(requiredWorkflows.length > 0 && action === "created" && issue?.pull_request &&
    repository?.full_name === repo.owner + "/" + repo.repo &&
    Number.isSafeInteger(repoId) && repoId > 0 && repository.default_branch === baseBranch &&
    Number.isSafeInteger(comment?.user?.id) && sender?.id === comment.user.id && match,
    "Not an authorized merge request");
  const head = match[1];
  const pull = { ...repo, pull_number: issue.number };

  async function baseSha() {
    const { data } = await github.rest.git.getRef({ ...repo, ref: "heads/" + baseBranch });
    return data.object.sha;
  }
  const base = context.sha;
  async function eligiblePull() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: pr } = await github.rest.pulls.get(pull);
      requireCondition(pr.state === "open" && pr.merged === false && pr.draft === false &&
        pr.user?.id === DEPENDABOT_ID && pr.user.login === "dependabot[bot]" &&
        pr.base.ref === baseBranch && pr.base.repo.id === repoId && pr.base.sha === base &&
        pr.head.repo?.id === repoId && pr.head.sha === head &&
        pr.head.ref.startsWith("dependabot/npm_and_yarn/" + baseBranch + "/"),
        "PR is not an eligible, current Dependabot update");
      if (pr.mergeable === true && pr.mergeable_state === "clean") return pr;
      if (pr.mergeable !== null && pr.mergeable_state !== "unknown") break;
      if (attempt < 2) await sleep(1000);
    }
    throw new Error("PR is not confirmed mergeable and clean");
  }
  const pr = await eligiblePull();

  // A single direct child is a true fast-forward and cannot introduce a merge commit.
  const { data: commit } = await github.rest.repos.getCommit({ ...repo, ref: head });
  requireCondition(commit.sha === head && commit.parents.length === 1 &&
    commit.parents[0].sha === base && commit.author?.id === DEPENDABOT_ID &&
    ((commit.committer?.id === WEB_FLOW_ID && commit.committer.login === "web-flow") ||
      (commit.committer?.id === DEPENDABOT_ID && commit.committer.login === "dependabot[bot]")) &&
    commit.commit.verification?.verified === true && commit.commit.verification.reason === "valid",
    "Expected a verified Dependabot commit directly on the current base");

  const files = commit.files; // Immutable reviewed commit, not a moving PR diff.
  requireCondition(pr.changed_files === 2 && files.length === 2 &&
    files.every(f => f.status === "modified") &&
    isDeepStrictEqual(files.map(f => f.filename).sort(), ["package.json", "pnpm-lock.yaml"]),
    "Only root package.json and pnpm-lock.yaml updates are eligible");

  const runPrefix = `PR #${issue.number} ${base} ${head}: `;
  async function latestRun(workflow) {
    const { data } = await github.rest.actions.listWorkflowRuns({
      ...repo, workflow_id: workflow, event: "pull_request", head_sha: head,
      branch: pr.head.ref, per_page: 100,
    });
    const runs = data.workflow_runs;
    requireCondition(runs.length > 0 && runs.length === data.total_count &&
      runs.every(run => Number.isSafeInteger(run.run_number)) &&
      new Set(runs.map(run => run.run_number)).size === runs.length,
      workflow + " run history missing, incomplete or ambiguous");

    // The run name captures the event revisions. PR associations can change later.
    const latest = runs.sort((a, b) => b.run_number - a.run_number)[0];
    requireCondition(latest.head_sha === head && latest.event === "pull_request" &&
      latest.head_branch === pr.head.ref && latest.repository?.id === repoId &&
      latest.head_repository?.id === repoId && latest.display_title?.startsWith(runPrefix) &&
      latest.status === "completed" && latest.conclusion === "success" &&
      Number.isSafeInteger(latest.id) && Number.isSafeInteger(latest.run_attempt) &&
      latest.run_attempt > 0 && Date.parse(latest.updated_at) < Date.parse(comment.created_at),
      workflow + " needs successful exact PR/base/head CI before authorization");
    return [latest.id, latest.run_attempt];
  }

  const checkCI = () => Promise.all(requiredWorkflows.map(latestRun));
  const selected = await checkCI();

  // These reads cannot be atomic with the non-forced ref write.
  await eligiblePull();
  const [currentBase, current] = await Promise.all([baseSha(), checkCI()]);
  requireCondition(currentBase === base && isDeepStrictEqual(current, selected),
    "Base or CI changed during verification");
  const { data: updated } = await github.rest.git.updateRef({
    ...repo, ref: "heads/" + baseBranch, sha: head, force: false,
  });
  requireCondition(updated.object.sha === head, "Unexpected ref update result; inspect " + baseBranch);
  core.notice("Fast-forwarded " + baseBranch + " to the reviewed commit " + head);
};
