const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const sync = require("./sync-android-version.cjs");

function fixture(t, version, versionCode) {
  const root = mkdtempSync(join(tmpdir(), "khie-version-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), JSON.stringify({ version }));
  const app = { expo: { version: "0.8.4", android: { versionCode, package: "org.khie" } } };
  const path = join(root, "app.json");
  const original = JSON.stringify(app);
  writeFileSync(path, original);
  return { run: () => sync(root), original, read: () => readFileSync(path, "utf8") };
}

test("syncs Expo and increments the Android build number exactly once", (t) => {
  const f = fixture(t, "0.9.0", 16);
  assert.equal(f.run(), true);
  assert.deepEqual(JSON.parse(f.read()).expo, {
    version: "0.9.0", android: { versionCode: 17, package: "org.khie" },
  });
  const saved = f.read();
  assert.equal(f.run(), false);
  assert.equal(f.read(), saved);
});

test("unchanged version leaves even the file formatting alone", (t) => {
  const f = fixture(t, "0.8.4", 16);
  assert.equal(f.run(), false);
  assert.equal(f.read(), f.original);
});

for (const [version, code] of [["0.9.0-rc.0", 16], ["0.9.0", 0], ["0.9.0", 2100000000]]) {
  test(`rejects invalid release input ${version}/${code} without mutation`, (t) => {
    const f = fixture(t, version, code);
    assert.throws(f.run);
    assert.equal(f.read(), f.original);
  });
}
