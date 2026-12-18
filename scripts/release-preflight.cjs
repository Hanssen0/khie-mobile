const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// Read-only snapshot: publication can still fail or race after this check.
module.exports = async function releasePreflight({ github, context, root = process.cwd(), createTag = false }) {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8"));
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(pkg.version)) {
    throw new Error("Release version must be a stable major.minor.patch version.");
  }
  if (app.expo.version !== pkg.version) {
    throw new Error("package.json and app.json release versions must match.");
  }
  const versionCode = app.expo.android.versionCode;
  if (!Number.isSafeInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
    throw new Error("Android versionCode must be a positive integer <= 2100000000.");
  }

  const tag = `v${pkg.version}`;
  // Successful lists establish absence. Never interpret a rejected request
  // (including 404, which can hide inaccessible resources) as a free version.
  const releases = await github.paginate(github.rest.repos.listReleases, {
    ...context.repo,
    per_page: 100,
  });
  const release = releases.find((item) => item.tag_name === tag);
  if (release && !release.draft) {
    return { tag, eligible: false };
  }
  if (release) {
    throw new Error(`Release ${tag} already has a draft; finish or remove it before retrying.`);
  }
  const { data: refs } = await github.rest.git.listMatchingRefs({
    ...context.repo,
    ref: `tags/${tag}`,
  });
  // The API also returns prefix matches (e.g. v0.8.40 for v0.8.4).
  const ref = `refs/tags/${tag}`;
  const existing = refs.find((item) => item.ref === ref);
  if (existing) {
    const sha = existing.object.type === "tag"
      ? (await github.rest.repos.getCommit({ ...context.repo, ref: `tags/${tag}` })).data.sha
      : existing.object.sha;
    if (sha !== context.sha) {
      throw new Error(`Tag ${tag} already points to another commit; it will not be moved.`);
    }
  } else if (createTag) {
    await github.rest.git.createRef({ ...context.repo, ref, sha: context.sha });
  }
  return { tag, eligible: true };
};
