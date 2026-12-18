const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

function syncAndroidVersion(root = process.cwd()) {
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const appPath = join(root, "app.json");
  const app = JSON.parse(readFileSync(appPath, "utf8"));
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error("The Android release version must be stable SemVer.");
  }
  const versionCode = app.expo.android.versionCode;
  if (!Number.isSafeInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
    throw new Error("Invalid Android versionCode.");
  }
  if (app.expo.version === version) return false;
  if (versionCode === 2100000000) {
    throw new Error("Cannot increment Android versionCode beyond its limit.");
  }
  app.expo.version = version;
  app.expo.android.versionCode++;
  writeFileSync(appPath, JSON.stringify(app, null, 2) + "\n");
  return true;
}

if (require.main === module) syncAndroidVersion();
module.exports = syncAndroidVersion;
