import { hexFrom, type Bytes } from "@ckb-ccc/core";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";

import { deriveAccount } from "./derivation";
import { SPHINCS_ALGORITHM } from "./types";

export async function deriveSphincsPublicKey(mnemonic: string): Promise<string> {
  const { account, privateKey } = deriveAccount(mnemonic, SPHINCS_ALGORITHM);
  try {
    return account.publicKey;
  } finally {
    privateKey.fill(0);
  }
}

export async function signSphincsDigest(
  mnemonic: string,
  expectedPublicKey: string,
  digest: Bytes,
): Promise<string | null> {
  const { account, privateKey } = deriveAccount(mnemonic, SPHINCS_ALGORITHM);
  try {
    return account.publicKey === expectedPublicKey
      ? hexFrom(slh_dsa_sha2_128s.sign(digest, privateKey))
      : null;
  } finally {
    privateKey.fill(0);
  }
}
