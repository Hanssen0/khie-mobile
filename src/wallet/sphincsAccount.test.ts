import {
  Address,
  bytesFrom,
  ClientPublicMainnet,
  ClientPublicTestnet,
  hexFrom,
  SignerSignType,
  Transaction,
} from "@ckb-ccc/core";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { describe, expect, it, vi } from "vitest";

import { deriveAccount, mnemonicFromEntropy } from "./derivation";
import { KhieSignerAdapter } from "./khieSignerAdapter";
import { LocalMnemonicSigningBackend } from "./localMnemonicBackend";
import { SPHINCS_ALGORITHM } from "./types";
import { sphincsLock } from "@ckb-ccc/sphincs-lock";

const mnemonic = mnemonicFromEntropy(new Uint8Array(32));
const expectedPublicKey =
  "0x76cd8809f8f1b818fda8adb99e82bd84122e784947af5ed2900022629dd0be4f";
const expectedArgs =
  "0xb950461c476d5f6274b4e7577eea80eff2cc04206f3cb0d3291af4532e81a79c";

function backendFixture() {
  const { account, privateKey } = deriveAccount(mnemonic, SPHINCS_ALGORITHM);
  privateKey.fill(0);
  const unlock = vi.fn(async () => mnemonic);
  return { account, backend: new LocalMnemonicSigningBackend(account, unlock), unlock };
}

describe("experimental SPHINCS+ account", () => {
  it.each([
    [ClientPublicMainnet, "ckb", "type", "0x302d35982f865ebcbedb9a9360e40530ed32adb8e10b42fbbe70d8312ff7cedf"],
    [ClientPublicTestnet, "ckt", "data2", "0x147ecbb5c5127d982ee1362d2c2bb4267803da2eb006d150e88af6caaa0a7eaf"],
  ] as const)("recovers the same account on %s using the selected client", async (Client, prefix, hashType, codeHash) => {
    const { account, backend } = backendFixture();
    expect(mnemonic.split(" ")).toHaveLength(24);
    expect(account.publicKey).toBe(expectedPublicKey);
    const client = new Client();
    const signer = backend.getReadOnlySigner(client);
    const address = await signer.getRecommendedAddressObj();
    expect(signer.client).toBe(client);
    expect(address.toString().startsWith(`${prefix}1`)).toBe(true);
    expect(address.script).toMatchObject({ args: expectedArgs, codeHash, hashType });
    const other = prefix === "ckb" ? new ClientPublicTestnet() : new ClientPublicMainnet();
    await expect(Address.fromString(address.toString(), other)).rejects.toThrow("Unknown address prefix");
    expect(signer.signType).toBe(SignerSignType.Unknown);
    const restored = deriveAccount(mnemonic, SPHINCS_ALGORITHM);
    try {
      expect(restored.account).toEqual(account);
    } finally {
      restored.privateKey.fill(0);
    }
    const legacy = deriveAccount(mnemonic);
    try {
      expect(legacy.account.publicKey).not.toBe(account.publicKey);
      expect(legacy.account.algorithm).toBeUndefined();
    } finally {
      legacy.privateKey.fill(0);
    }
  });

  it("rejects arbitrary-message requests on both networks before accessing the vault", async () => {
    const { backend, unlock } = backendFixture();
    const mainnet = new ClientPublicMainnet();
    const testnet = new ClientPublicTestnet();
    const operation = vi.fn();
    await expect(backend.withSigner(mainnet, "message", operation)).rejects.toThrow("message signing");
    await expect(backend.withSigner(testnet, "message", operation)).rejects.toThrow("message signing");
    await expect(backend.exportPrivateKey()).rejects.toThrow("mnemonic");
    expect(unlock).not.toHaveBeenCalled();
    expect(operation).not.toHaveBeenCalled();
  });

  it.each([
    ["mainnet", ClientPublicMainnet, "0x4598d00df2f3dc8bc40eee38689a539c94f6cc3720b7a2a6746736daa60f500a"],
    ["Pudge", ClientPublicTestnet, "0x631d9a6049fb1fc3790e89d9daf35abe535b5e754cd8c3404319319710f0b106"],
  ] as const)(
    "signs with the selected %s code dependency, one group witness, and custom output policy",
    async (_name, Client, expectedDepHash) => {
      const { account, backend, unlock } = backendFixture();
      const network = new Client();
      const txHash = hexFrom("0x" + "77".repeat(32));
      const send = vi.spyOn(network, "sendTransactionNoCache").mockResolvedValue(txHash);
      const signer = new KhieSignerAdapter(network, backend);
      const { script: lock } = await signer.getRecommendedAddressObj();
      const previous = Transaction.from({
        outputs: [0, 1].map(() => ({ capacity: 100_00000000n, lock })),
        outputsData: ["0x", "0x"],
      });
      const readPrevious = vi.spyOn(network, "getTransactionNoCache").mockResolvedValue(undefined);
      const tx = Transaction.from({
        inputs: [0, 1].map((index) => ({
          outPoint: { txHash: previous.hash(), index },
          cellOutput: { capacity: 100_00000000n, lock },
          outputData: "0x",
        })),
        outputs: [{ capacity: 100_00000000n, lock }],
      });
      await tx.completeFeeBy(signer, 1_000n, undefined, { shouldAddInputs: false });
      expect(unlock).not.toHaveBeenCalled();
      expect(tx.outputs).toHaveLength(2);
      expect(tx.outputs[1]?.lock.eq(lock)).toBe(true);
      expect(await tx.getFeeRate(network)).toBeGreaterThanOrEqual(1_000n);
      expect(await signer.sendTransaction(tx)).toBe(txHash);
      expect(unlock).toHaveBeenCalledExactlyOnceWith("signTransaction", undefined);
      expect(readPrevious).not.toHaveBeenCalledWith(previous.hash());
      expect(send).toHaveBeenCalledOnce();
      const [signedLike, validator] = send.mock.calls[0]!;
      const signed = Transaction.from(signedLike);
      expect(validator).toBe("passthrough");
      expect(signed.cellDeps).toHaveLength(1);
      expect(signed.cellDeps[0]).toMatchObject({
        depType: "code",
        outPoint: { txHash: expectedDepHash, index: 0n },
      });
      expect(signed.hash()).toBe(tx.hash());
      expect(signed.toBytes().length).toBe(tx.toBytes().length);

      // Check the actual signature generated by the backend, against the hash
      // requested by the same CCC package. CCC verifies its digest with an
      // independent vector; this test checks the wallet/adapter integration.
      const capture = vi.fn((_: Uint8Array) => new Uint8Array(7856));
      class DigestCaptureSigner extends sphincsLock.SignerPublicKey {
        protected override signDigest(digest: Uint8Array): Uint8Array {
          return capture(digest);
        }
      }
      const reference = new DigestCaptureSigner(network, {
        publicKey: account.publicKey,
        parameterSet: "sha2-128s",
      });
      await reference.signOnlyTransaction(tx);
      const signature = bytesFrom(signed.getWitnessArgsUnsafe(0)!.lock!).slice(5 + 32);
      expect(signature).toHaveLength(7856);
      expect(slh_dsa_sha2_128s.verify(signature, capture.mock.calls[0]![0], bytesFrom(account.publicKey))).toBe(true);
    },
    20_000,
  );

  it("honors wallet request cancellation after unlock", async () => {
    const { account } = backendFixture();
    const controller = new AbortController();
    const backend = new LocalMnemonicSigningBackend(account, async () => {
      controller.abort(new Error("user canceled"));
      return mnemonic;
    }).forRequest(controller.signal, () => undefined);
    const operation = vi.fn();
    await expect(backend.withSigner(new ClientPublicTestnet(), "transaction", operation)).rejects.toThrow("user canceled");
    expect(operation).not.toHaveBeenCalled();
  });
});
