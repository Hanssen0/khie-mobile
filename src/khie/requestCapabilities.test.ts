import {
  bytesFrom,
  ClientPublicMainnet,
  ClientPublicTestnet,
  ClientTransactionResponse,
  hexFrom,
  SignerJsonRpcErrorCode,
  SignerJsonRpcProviderSession,
  SignerSignType,
  Transaction,
} from "@ckb-ccc/core";
import { JsonRpcTransformers } from "@ckb-ccc/core/advanced";
import { describe, expect, it, vi } from "vitest";

import { deriveAccount, mnemonicFromEntropy } from "../wallet/derivation";
import { KhieSignerAdapter } from "../wallet/khieSignerAdapter";
import { LocalMnemonicSigningBackend } from "../wallet/localMnemonicBackend";
import { SPHINCS_ALGORITHM } from "../wallet/types";
import { ApprovalQueue } from "./approvalQueue";
import { isKhieSigningRequestSupported } from "./requestCapabilities";

const mnemonic = mnemonicFromEntropy(new Uint8Array(32));
const proofHash = hexFrom("0x" + "77".repeat(32));

describe("Khie RPC wallet capabilities", () => {
  it.each([
    ["ckb-mainnet", ClientPublicMainnet],
    ["ckb-testnet", ClientPublicTestnet],
  ] as const)(
    "connects and signs an ordinary transaction on %s without enabling off-chain signatures",
    async (networkId, Client) => {
      const currentClient = new Client({ url: "http://127.0.0.1:1" });
      const { account, privateKey } = deriveAccount(mnemonic, SPHINCS_ALGORITHM);
      privateKey.fill(0);
      const unlock = vi.fn(async () => mnemonic);
      const backend = new LocalMnemonicSigningBackend(account, unlock);
      let signer = new KhieSignerAdapter(currentClient, backend);
      const clearCache = vi.spyOn(currentClient.cache, "clear");
      const cachedInput = { txHash: proofHash, index: 0 };
      await currentClient.cache.markUnusable(cachedInput);
      const queue = new ApprovalQueue();
      const enqueue = vi.spyOn(queue, "enqueue");
      const notifyWallet = vi.fn();
      const owner = SignerJsonRpcProviderSession.open({
        getSigner: () => signer,
        connect: async () => {
          signer = await KhieSignerAdapter.forConnection(currentClient, backend);
          return signer;
        },
        confirmRequest: async (request, options) => {
          if (!isKhieSigningRequestSupported(request, backend.capabilities)) {
            notifyWallet();
            return false;
          }
          const context = { signal: options!.signal!, cancel: () => undefined };
          try {
            return await queue.enqueue(request, context);
          } finally {
            queue.complete(context);
          }
        },
      });
      const rpc = (method: string, id: string, sessionId?: string, ...params: unknown[]) =>
        owner.value.handle({
          id,
          jsonrpc: "2.0",
          method,
          params: [{ request_id: id, ...(sessionId && { session_id: sessionId }) }, ...params],
        });
      try {
        const info = await rpc("get_info", "info") as { session_id: string; sign_type: SignerSignType };
        expect(info.sign_type).toBe(SignerSignType.Unknown);
        const sessionId = info.session_id;
        const rejected = rpc("connect", "rejected-connect", sessionId, networkId);
        const rejection = expect(rejected).rejects.toMatchObject({
          code: SignerJsonRpcErrorCode.UserRejected,
        });
        await vi.waitFor(() => expect(queue.current?.request).toEqual({ method: "connect", networkId }));
        expect(clearCache).not.toHaveBeenCalled();
        queue.respond(queue.current!.id, false);
        await rejection;
        expect(clearCache).not.toHaveBeenCalled();
        expect(await currentClient.cache.isUnusable(cachedInput)).toBe(true);
        await vi.waitFor(() => expect(queue.current).toBeUndefined());

        const connect = rpc("connect", "connect", sessionId, networkId);
        await vi.waitFor(() => expect(queue.current?.request).toEqual({ method: "connect", networkId }));
        expect(owner.value.isConnected).toBe(false);
        expect(clearCache).not.toHaveBeenCalled();
        queue.respond(queue.current!.id, true);
        await expect(connect).resolves.toBeNull();
        expect(owner.value.isConnected).toBe(true);
        expect(clearCache).toHaveBeenCalledOnce();
        expect(await currentClient.cache.isUnusable(cachedInput)).toBe(false);
        const signOnly = vi.spyOn(signer, "signOnlyTransaction");
        expect(unlock).not.toHaveBeenCalled();

        const { script: lock } = await signer.getRecommendedAddressObj();
        await expect(rpc("get_scripts", "scripts", sessionId)).resolves.toEqual([
          JsonRpcTransformers.scriptFrom(lock),
        ]);
        await expect(rpc("sign_message", "message", sessionId, { type: "string", value: "hello" }))
          .rejects.toMatchObject({
            code: SignerJsonRpcErrorCode.UserRejected,
            message: "User rejected request",
          });
        await expect(rpc("get_result", "message-result", sessionId, "message"))
          .rejects.toMatchObject({ code: SignerJsonRpcErrorCode.UserRejected, message: "User rejected request" });

        const output = { capacity: 100_00000000n, lock };
        const transaction = (txHash: string, index: bigint) => Transaction.from({
          inputs: [{ previousOutput: { txHash, index }, since: 0n }],
          outputs: [output],
          outputsData: ["0x"],
        });
        await expect(rpc("sign_transaction", "proof", sessionId,
          JsonRpcTransformers.transactionFrom(transaction(proofHash, 0xffffffffn))))
          .rejects.toMatchObject({
            code: SignerJsonRpcErrorCode.UserRejected,
            message: "User rejected request",
          });
        expect(queue.current).toBeUndefined();
        expect(enqueue).toHaveBeenCalledTimes(2);
        expect(notifyWallet).toHaveBeenCalledTimes(2);
        expect(unlock).not.toHaveBeenCalled();

        const previous = Transaction.from({ outputs: [output], outputsData: ["0x"] });
        const txHash = previous.hash();
        const tx = transaction(txHash, 0n);
        const getTransaction = vi.spyOn(currentClient, "getTransactionNoCache").mockResolvedValue(
          ClientTransactionResponse.from({ transaction: previous, status: "committed" }),
        );
        const send = vi.spyOn(currentClient, "sendTransaction");
        const prepareResult = await rpc("prepare_transaction", "prepare", sessionId,
          JsonRpcTransformers.transactionFrom(tx)) as Parameters<typeof JsonRpcTransformers.transactionTo>[0];
        const pending = rpc("sign_transaction", "transaction", sessionId, prepareResult);
        await vi.waitFor(() => expect(queue.current?.request.method).toBe("sign_transaction"));
        const approval = queue.current!;
        const display = approval.request;
        const canonical = enqueue.mock.lastCall?.[0];
        if (display.method !== "sign_transaction" || canonical?.method !== "sign_transaction") {
          throw new Error("Missing transaction approval");
        }
        expect(display.transaction).not.toBe(canonical.transaction);
        expect(await display.transaction.getFee(currentClient)).toBe(0n);
        expect(display.transaction.inputs[0]?.cellOutput?.lock.eq(lock)).toBe(true);
        expect(display.transaction.inputs[0]?.outputData).toBe("0x");
        expect(canonical.transaction.inputs[0]?.cellOutput).toBeUndefined();
        expect(canonical.transaction.inputs[0]?.outputData).toBeUndefined();
        expect(unlock).not.toHaveBeenCalled();
        queue.respond(approval.id, true);
        const rpcSigned = await pending as Parameters<typeof JsonRpcTransformers.transactionTo>[0];
        const signed = JsonRpcTransformers.transactionTo(rpcSigned);
        expect(signOnly).toHaveBeenCalledExactlyOnceWith(canonical.transaction);
        expect(signed.outputs[0]?.lock.eq(lock)).toBe(true);
        expect(bytesFrom(signed.getWitnessArgsUnsafe(0)!.lock!)).toHaveLength(7893);
        expect(getTransaction).toHaveBeenCalledWith(txHash);
        expect(unlock).toHaveBeenCalledExactlyOnceWith("signTransaction", undefined);
        expect(send).not.toHaveBeenCalled();
      } finally {
        await owner.dispose();
      }
    },
    20_000,
  );

  it("leaves Standard wallet message approval available", () => {
    const capabilities = new Set(["message", "transaction"] as const);
    expect(isKhieSigningRequestSupported({
      method: "sign_message", message: { type: "string", value: "hello" },
    }, capabilities)).toBe(true);
  });
});
