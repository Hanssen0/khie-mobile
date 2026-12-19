import { beforeEach, describe, expect, it, vi } from "vitest";

import { SPHINCS_DERIVATION_PATH } from "./types";

const { requireOptionalNativeModule } = vi.hoisted(() => ({
  requireOptionalNativeModule: vi.fn(),
}));

vi.mock("expo", () => ({
  requireNativeModule: (name: string) => {
    const nativeModule = requireOptionalNativeModule(name);
    if (!nativeModule) throw new Error(`Cannot find native module '${name}'`);
    return nativeModule;
  },
  requireOptionalNativeModule,
}));

const mnemonic = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const publicKey = "0x" + "11".repeat(32);
const digest = new Uint8Array(32).fill(0xab);

describe("Android post-quantum backend", () => {
  beforeEach(() => {
    requireOptionalNativeModule.mockReset();
    vi.resetModules();
  });

  it("loads without native signing and asks for a rebuild only on post-quantum operations", async () => {
    requireOptionalNativeModule.mockReturnValue(null);
    const { deriveSphincsPublicKey, signSphincsDigest } = await import("./sphincsBackend.android");
    expect(requireOptionalNativeModule).not.toHaveBeenCalled();

    await expect(deriveSphincsPublicKey(mnemonic)).rejects.toThrow("Rebuild and reinstall");
    await expect(signSphincsDigest(mnemonic, publicKey, digest)).rejects.toThrow("Rebuild and reinstall");
  });

  it("forwards the normalized inputs to native signing when installed", async () => {
    const derivePublicKey = vi.fn().mockResolvedValue(publicKey);
    const signDigest = vi.fn().mockResolvedValue("0x22");
    requireOptionalNativeModule.mockReturnValue({ derivePublicKey, signDigest });
    const { deriveSphincsPublicKey, signSphincsDigest } = await import("./sphincsBackend.android");
    const input = `  ${mnemonic.toUpperCase()}  `;

    await expect(deriveSphincsPublicKey(input)).resolves.toBe(publicKey);
    await expect(signSphincsDigest(input, publicKey, digest)).resolves.toBe("0x22");
    expect(derivePublicKey).toHaveBeenCalledExactlyOnceWith(mnemonic, SPHINCS_DERIVATION_PATH);
    expect(signDigest).toHaveBeenCalledExactlyOnceWith(
      mnemonic, SPHINCS_DERIVATION_PATH, publicKey, "0x" + "ab".repeat(32),
    );
  });
});
