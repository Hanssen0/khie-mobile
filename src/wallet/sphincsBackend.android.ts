import { hexFrom, type Bytes } from "@ckb-ccc/core";
import requireNativeSphincs from "@khie/sphincs-native";

import { assertValidMnemonic } from "./derivation";
import { SPHINCS_DERIVATION_PATH } from "./types";

export async function deriveSphincsPublicKey(mnemonic: string): Promise<string> {
  return requireNativeSphincs().derivePublicKey(
    assertValidMnemonic(mnemonic), SPHINCS_DERIVATION_PATH,
  );
}

export async function signSphincsDigest(
  mnemonic: string,
  expectedPublicKey: string,
  digest: Bytes,
): Promise<string | null> {
  return requireNativeSphincs().signDigest(
    assertValidMnemonic(mnemonic), SPHINCS_DERIVATION_PATH, expectedPublicKey, hexFrom(digest),
  );
}
