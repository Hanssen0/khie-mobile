const assert = require("node:assert/strict");
const { test } = require("node:test");
const merge = require("./dependabot-merge.cjs");

const base = "a".repeat(40);
const head = "b".repeat(40);
const next = "c".repeat(40);
const repo = { id: 123, full_name: "example/project", default_branch: "development" };
const baseBranch = repo.default_branch;
const bot = { id: 49699333, login: "dependabot[bot]" };
const reviewer = { id: 456 };
const branch = "dependabot/npm_and_yarn/" + baseBranch + "/production-dependencies-example";
const policy = { baseBranch, requiredWorkflows: ["unit.yml", "build.yml"] };
const runTitle = `PR #12 ${base} ${head}: Bump dependencies`;

function fixture() {
  const pr = {
    state: "open", draft: false, merged: false, user: bot, mergeable: true,
    mergeable_state: "clean", changed_files: 2,
    head: { sha: head, ref: branch, repo }, base: { sha: base, ref: baseBranch, repo },
  };
  const commit = { sha: head, parents: [{ sha: base }], author: bot,
    committer: { id: 19864447, login: "web-flow" },
    commit: { verification: { verified: true, reason: "valid" } },
    files: [{ filename: "package.json", status: "modified" },
      { filename: "pnpm-lock.yaml", status: "modified" }] };
  function run(id) {
    return { id, head_sha: head, head_branch: branch, event: "pull_request",
      status: "completed", conclusion: "success", run_number: 1, run_attempt: 1,
      repository: repo, head_repository: repo, display_title: runTitle,
      updated_at: "2026-01-01T12:00:00Z" };
  }
  const payload = { action: "created", issue: { number: 12, pull_request: {} },
    comment: { body: "/dependabot-merge " + head, user: reviewer, created_at: "2026-01-01T12:01:00Z" },
    sender: reviewer, repository: repo };
  const context = { repo: { owner: "example", repo: "project" }, sha: base, payload };
  const f = { pr, commit, payload, unit: run(42), apk: run(43), writes: [], reads: [], base };
  const rest = {
    git: {
      getRef: async () => ({ data: { object: { sha: f.base } } }),
      updateRef: async params => {
        f.writes.push(params);
        return { data: { object: { sha: params.sha } } };
      },
    },
    pulls: { get: async () => ({ data: f.reads.length ? f.finalPR ?? pr : pr }) },
    repos: { getCommit: async ({ ref }) => {
      assert.equal(ref, head);
      return { data: commit };
    } },
    actions: { listWorkflowRuns: async params => {
      const id = params.workflow_id;
      assert.deepEqual(params, { ...context.repo, workflow_id: id, event: "pull_request",
        head_sha: head, branch, per_page: 100 });
      const current = f.reads.includes(id) ? f.finalAPK ?? f.apk : f.apk;
      f.reads.push(id);
      const runs = id === "unit.yml" ? [f.unit] : f.runs ?? [current];
      return { data: { total_count: f.total ?? runs.length, workflow_runs: runs } };
    } },
  };
  f.merge = () => merge({ policy, context, core: { notice() {} }, github: { rest }, sleep: async () => {} });
  return f;
}

test("fast-forwards only to the reviewed SHA after refreshing both workflows", async () => {
  const f = fixture();
  f.runs = [{ ...f.apk, run_number: 2, run_attempt: 2 }, { ...f.apk, conclusion: "failure" }];
  await f.merge();
  assert.deepEqual(f.reads, [...policy.requiredWorkflows, ...policy.requiredWorkflows]);
  assert.deepEqual(f.writes, [{ owner: "example", repo: "project",
    ref: "heads/" + baseBranch, sha: head, force: false }]);
});

for (const [name, change] of Object.entries({
  "edited comment": f => f.payload.action = "edited",
  "different sender": f => f.payload.sender = { id: 99 },
  "extra text": f => f.payload.comment.body += " please",
  "short SHA": f => f.payload.comment.body = "/dependabot-merge abc",
  "wrong SHA": f => f.payload.comment.body = "/dependabot-merge " + next,
  "closed": f => f.pr.state = "closed",
  "draft": f => f.pr.draft = true,
  "blocked by protection": f => f.pr.mergeable_state = "blocked",
  "unresolved mergeability": f => f.pr.mergeable = null,
  "impostor": f => f.pr.user = { ...bot, id: 99 },
  "fork": f => f.pr.head.repo = { id: 99 },
  "wrong base": f => f.pr.base.ref = "other",
  "stale base": f => f.pr.base.sha = next,
  "head moved": f => f.finalPR = { ...f.pr, head: { ...f.pr.head, sha: next } },
  "base moved": f => f.base = next,
  "different author": f => f.commit.author = reviewer,
  "different committer": f => f.commit.committer = reviewer,
  "unsigned": f => f.commit.commit.verification.verified = false,
  "not direct child": f => f.commit.parents[0].sha = next,
  "merge commit": f => f.commit.parents.push({ sha: next }),
  "workflow edit": f => f.commit.files[0].filename = ".github/workflows/test.yml",
  "extra script": f => f.commit.files.push({ filename: "script.sh", status: "modified" }),
  "renamed": f => f.commit.files[0].status = "renamed",
  "missing CI": f => f.runs = [],
  "partial history": f => f.total = 101,
  "ambiguous CI": f => f.runs = [f.apk, { ...f.apk, id: 45 }],
  "fork CI": f => f.apk.head_repository = { id: 99 },
  "wrong event": f => f.apk.event = "push",
  "wrong PR": f => f.apk.display_title = runTitle.replace("#12", "#13"),
  "old base CI": f => f.apk.display_title = runTitle.replace(base, next),
  "old head CI": f => f.apk.head_sha = next,
  "failed unit": f => f.unit.conclusion = "failure",
  "cancelled APK": f => f.apk.conclusion = "cancelled",
  "newer failure": f => f.runs = [f.apk, { ...f.apk, run_number: 2, conclusion: "failure" }],
  "pending rerun": f => f.apk.status = "in_progress",
  "CI after authorization": f => f.apk.updated_at = "2026-01-01T12:02:00Z",
  "rerun during checks": f => f.finalAPK = { ...f.apk, run_attempt: 2 },
  "replacement run": f => f.finalAPK = { ...f.apk, id: 99 },
})) {
  test("rejects " + name, async () => {
    const f = fixture();
    change(f);
    await assert.rejects(f.merge(), { name: "Error" });
    assert.deepEqual(f.writes, []);
  });
}
