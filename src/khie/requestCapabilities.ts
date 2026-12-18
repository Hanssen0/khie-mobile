import type { SignerJsonRpcConfirmation, Transaction } from "@ckb-ccc/core";

import type { SigningCapability } from "../wallet/types";

// Match CCC's synthetic input format used for off-chain lock proofs. It
// rebuilds this input from the first output rather than looking up a cell.
function isLockProof(transaction: Transaction): boolean {
  const input = transaction.inputs[0];
  if (!input || transaction.inputs.length !== 1 || !transaction.outputs[0]) return false;
  const { index, txHash } = input.previousOutput;
  return index === 0xffffffffn &&
    /^0x[0-9a-f]{64}$/.test(txHash) && !/^0x0+$/.test(txHash);
}

export function isKhieSigningRequestSupported(
  request: SignerJsonRpcConfirmation,
  capabilities: ReadonlySet<SigningCapability>,
): boolean {
  if (capabilities.has("message")) return true;
  if (request.method === "sign_message") return false;
  return request.method !== "sign_transaction" || !isLockProof(request.transaction);
}
