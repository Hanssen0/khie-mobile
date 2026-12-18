const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const preflight = require("./release-preflight.cjs");

const sha = "a".repeat(40);
const repo = { owner: "Hanssen0", repo: "khie-mobile" };
function fixture(t, { version = "0.8.4", appVersion = version, versionCode = 16,
  releases = [], refs = [], taggedCommit = sha, failure, failAt = "releases" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "khie-preflight-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), JSON.stringify({ version }));
  writeFileSync(join(root, "app.json"), JSON.stringify({ expo: {
    version: appVersion, android: { versionCode },
  } }));
  const calls = [];
  const listReleases = () => assert.fail("Release listing must use pagination");
  const github = {
    paginate: async (method, params) => {
      assert.equal(method, listReleases);
      assert.deepEqual(params, { ...repo, per_page: 100 });
      calls.push("releases");
      if (failure && failAt === "releases") throw failure;
      return releases;
    },
    rest: {
      repos: { listReleases, getCommit: async (params) => {
        assert.deepEqual(params, { ...repo, ref: `tags/v${version}` });
        calls.push("resolve-tag");
        return { data: { sha: taggedCommit } };
      } },
      git: {
        createRef: async (params) => {
          assert.deepEqual(params, { ...repo, ref: `refs/tags/v${version}`, sha });
          calls.push("create");
          if (failure && failAt === "create") throw failure;
        },
        listMatchingRefs: async (params) => {
        assert.deepEqual(params, { ...repo, ref: `tags/v${version}` });
        calls.push("refs");
        if (failure && failAt === "refs") throw failure;
        return { data: refs };
      } },
    },
  };
  return { run: (createTag = false) => preflight({ github, context: { repo, sha }, root, createTag }), calls };
}

test("fresh version passes with successful empty release and tag lists", async (t) => {
  const f = fixture(t);
  assert.deepEqual(await f.run(), { tag: "v0.8.4", eligible: true });
  assert.deepEqual(f.calls, ["releases", "refs"]);
});

test("unrelated releases and prefix-matching tags do not occupy the version", async (t) => {
  const f = fixture(t, { releases: [{ tag_name: "v0.8.3" }],
    refs: [{ ref: "refs/tags/v0.8.40" }, { ref: "refs/tags/v0.8.4-rc.1" }] });
  assert.deepEqual(await f.run(), { tag: "v0.8.4", eligible: true });
});

test("an exact published release skips without touching tags", async (t) => {
  const f = fixture(t, { releases: [
    ...Array.from({ length: 100 }, (_, i) => ({ tag_name: `v0.7.${i}` })),
    { draft: false, tag_name: "v0.8.4" },
  ] });
  assert.deepEqual(await f.run(true), { tag: "v0.8.4", eligible: false });
  assert.deepEqual(f.calls, ["releases"]);
});

test("an exact draft is not published or overwritten", async (t) => {
  const f = fixture(t, { releases: [{ draft: true, tag_name: "v0.8.4" }] });
  await assert.rejects(f.run(true), /already has a draft/);
  assert.deepEqual(f.calls, ["releases"]);
});

test("publish phase creates a tag at the exact built commit", async (t) => {
  const f = fixture(t);
  assert.deepEqual(await f.run(true), { tag: "v0.8.4", eligible: true });
  assert.deepEqual(f.calls, ["releases", "refs", "create"]);
});

test("a concurrent tag creation conflict stops publication", async (t) => {
  const failure = Object.assign(new Error("Tag was concurrently created"), { status: 422 });
  const f = fixture(t, { failure, failAt: "create" });
  await assert.rejects(f.run(true), (error) => error === failure);
  assert.deepEqual(f.calls, ["releases", "refs", "create"]);
});

for (const type of ["commit", "tag"]) {
  test(`reuse a ${type} ref only when it resolves to the built commit`, async (t) => {
    const f = fixture(t, { refs: [{ ref: "refs/tags/v0.8.4", object: { type, sha } }] });
    assert.deepEqual(await f.run(true), { tag: "v0.8.4", eligible: true });
    assert.deepEqual(f.calls, type === "tag" ? ["releases", "refs", "resolve-tag"] : ["releases", "refs"]);
  });

  test(`reject a ${type} ref pointing at another commit`, async (t) => {
    const other = "b".repeat(40);
    const f = fixture(t, { refs: [{ ref: "refs/tags/v0.8.4", object: { type, sha: other } }], taggedCommit: other });
    await assert.rejects(f.run(true), /points to another commit/);
    assert.ok(!f.calls.includes("create"));
  });
}

for (const failAt of ["releases", "refs"]) {
  for (const status of [401, 403, 404, 409, 429, 500, undefined]) {
    test(`${failAt}: HTTP ${status ?? "network failure"} propagates unchanged`, async (t) => {
      const failure = Object.assign(new Error(status ? `HTTP ${status}` : "fetch failed: ECONNRESET"), { status });
      const f = fixture(t, { failAt, failure });
      await assert.rejects(f.run(), (error) => error === failure);
      assert.deepEqual(f.calls, failAt === "releases" ? ["releases"] : ["releases", "refs"]);
    });
  }
}

for (const options of [
  { appVersion: "0.8.3" }, { version: "0.8.4-rc.1" }, { version: "0.08.4" },
  { versionCode: 0 }, { versionCode: 1.5 }, { versionCode: 2100000001 },
]) {
  test(`invalid manifest fails before API access: ${JSON.stringify(options)}`, async (t) => {
    const f = fixture(t, options);
    await assert.rejects(f.run());
    assert.deepEqual(f.calls, []);
  });
}

test("checkout manifests agree on the release and Android build versions", () => {
  const pkg = JSON.parse(readFileSync(join(__dirname, "../package.json"), "utf8"));
  const app = JSON.parse(readFileSync(join(__dirname, "../app.json"), "utf8"));
  assert.equal(pkg.version, app.expo.version);
  assert.ok(Number.isSafeInteger(app.expo.android.versionCode));
});
