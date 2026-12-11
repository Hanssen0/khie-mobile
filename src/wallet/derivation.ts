import { bytesFrom, hexFrom } from "@ckb-ccc/core";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { HDKey } from "@scure/bip32";
import {
  entropyToMnemonic,
  mnemonicToSeedSync,
  validateMnemonic,
} from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

import { LocalizedError } from "../errors";
import {
  CKB_DERIVATION_PATH, SPHINCS_ALGORITHM, SPHINCS_DERIVATION_PATH,
  type AccountDescriptor, type MnemonicAlgorithm,
} from "./types";

export function normalizeMnemonic(value: string): string {
  return value.trim().toLowerCase().split(/\s+/u).join(" ");
}

export function assertValidMnemonic(value: string): string {
  const normalized = normalizeMnemonic(value);
  const count = normalized ? normalized.split(" ").length : 0;
  if ((count !== 12 && count !== 24) || !validateMnemonic(normalized, wordlist)) {
    throw new LocalizedError(
      "invalidMnemonic",
      "Enter a valid 12- or 24-word English BIP-39 mnemonic",
    );
  }
  return normalized;
}

export function mnemonicFromEntropy(entropy: Uint8Array): string {
  if (entropy.byteLength !== 16 && entropy.byteLength !== 32) {
    throw new LocalizedError(
      "invalidEntropy",
      "A new wallet requires 128 or 256 bits of secure random entropy",
    );
  }
  return entropyToMnemonic(entropy, wordlist);
}

export function deriveAccount(
  mnemonicValue: string,
  algorithm: MnemonicAlgorithm = "secp256k1",
): {
  account: AccountDescriptor;
  privateKey: Uint8Array;
} {
  const mnemonic = assertValidMnemonic(mnemonicValue);
  const masterSeed = mnemonicToSeedSync(mnemonic);
  if (algorithm === SPHINCS_ALGORITHM) {
    // Domain separation keeps this key independent of the legacy CKB HD key.
    try {
      const seed = hkdf(
        sha256, masterSeed, undefined, bytesFrom(SPHINCS_DERIVATION_PATH, "utf8"),
        48,
      );
      try {
        const { publicKey, secretKey } = slh_dsa_sha2_128s.keygen(seed);
        return {
          account: { algorithm, derivationPath: SPHINCS_DERIVATION_PATH, publicKey: hexFrom(publicKey) },
          privateKey: secretKey,
        };
      } finally {
        seed.fill(0);
      }
    } finally {
      masterSeed.fill(0);
    }
  }

  let child;
  try {
    child = HDKey.fromMasterSeed(masterSeed).derive(CKB_DERIVATION_PATH);
  } finally {
    masterSeed.fill(0);
  }
  if (!child.privateKey || !child.publicKey) {
    throw new LocalizedError(
      "derivationFailed",
      "Unable to derive a CKB account from the mnemonic",
    );
  }

  return {
    account: {
      derivationPath: CKB_DERIVATION_PATH,
      publicKey: hexFrom(child.publicKey),
    },
    privateKey: Uint8Array.from(child.privateKey),
  };
}
