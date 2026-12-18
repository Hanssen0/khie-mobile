import { describe, expect, it, vi } from "vitest";

import { CKB_DERIVATION_PATH, SPHINCS_ALGORITHM, SPHINCS_DERIVATION_PATH, type MnemonicWalletProfile } from "../wallet/types";
import { loadSphincsNoticeDismissal, saveSphincsNoticeDismissal, shouldShowSphincsNotice } from "./sphincsNotice";

const secureStore = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    getItemAsync: vi.fn(async (key: string) => values.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => { values.set(key, value); }),
  };
});
vi.mock("expo-secure-store", () => secureStore);

const existing: MnemonicWalletProfile = { id: "existing", kind: "mnemonic", derivationPath: CKB_DERIVATION_PATH, publicKey: "0x00", version: 5, createdAt: "" };
const postQuantum: MnemonicWalletProfile = { ...existing, id: "post-quantum", algorithm: SPHINCS_ALGORITHM, derivationPath: SPHINCS_DERIVATION_PATH };

describe("post-quantum wallet introduction", () => {
  it("shows only once a wallet exists and only if no SPHINCS+ wallet is present", () => {
    expect(shouldShowSphincsNotice([existing], false)).toBe(true);
    expect(shouldShowSphincsNotice([], false)).toBe(false);
    expect(shouldShowSphincsNotice([existing, postQuantum], false)).toBe(false);
    expect(shouldShowSphincsNotice([existing], undefined)).toBe(false);
  });

  it("preserves dismissal on a later load", async () => {
    expect(await loadSphincsNoticeDismissal()).toBe(false);
    await expect(saveSphincsNoticeDismissal()).resolves.toBe(true);
    expect(shouldShowSphincsNotice([existing], await loadSphincsNoticeDismissal())).toBe(false);
  });

  it("does not confirm dismissal before the write completes", async () => {
    let completeWrite!: () => void;
    secureStore.setItemAsync.mockImplementationOnce(() => new Promise<void>((resolve) => { completeWrite = resolve; }));
    const hide = vi.fn();
    const pending = saveSphincsNoticeDismissal().then(hide);
    await Promise.resolve();
    expect(hide).not.toHaveBeenCalled();
    completeWrite();
    await pending;
    expect(hide).toHaveBeenCalledWith(true);
  });

  it("leaves the notice retryable when the write fails", async () => {
    const failure = new Error("write failed");
    secureStore.setItemAsync.mockRejectedValueOnce(failure);
    const hide = vi.fn();
    const showError = vi.fn();
    await saveSphincsNoticeDismissal().then(hide).catch(showError);
    expect(hide).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith(failure);
  });
});
