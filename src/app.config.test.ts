import type { ExpoConfig } from "expo/config";
import { afterEach, expect, it, vi } from "vitest";

import { expo } from "../app.json";

afterEach(() => vi.unstubAllEnvs());

it.each([undefined, "0", "1"])("resolves Android identity for KHIE_TEST_APK=%s", async (flag) => {
  vi.stubEnv("KHIE_TEST_APK", flag);
  vi.stubEnv("KHIE_BUILD_COMMIT", "fixture");
  vi.resetModules();
  const { default: configure } = await import("../app.config");
  const app = configure({
    config: expo as ExpoConfig,
    projectRoot: process.cwd(),
    staticConfigPath: null,
    packageJsonPath: null,
  });

  const test = flag === "1";
  expect(app.name).toBe(test ? "Khie Wallet Test" : "Khie Wallet");
  expect(app.android?.package).toBe(test ? "com.hanssen0.khiemobile.test" : "com.hanssen0.khiemobile");
  expect(app.android?.intentFilters).toEqual(test ? [] : expo.android.intentFilters);
});
