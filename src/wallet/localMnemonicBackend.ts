import {
  SignerCkbPrivateKey,
  SignerCkbPublicKey,
  hexFrom,
  type Client,
  type Signer,
} from "@ckb-ccc/core";

import { SignerCkbSphincs, SPHINCS_LOCK_TESTNET } from "./vendor/ccc-sphincs-lock";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";

import { LocalizedError } from "../errors";
import type { WalletAuthenticationPurpose } from "../storage/walletVault";
import { SPHINCS_ALGORITHM } from "./types";
import { deriveAccount } from "./derivation";
import type {
  AccountDescriptor,
  ExportableSigningBackend,
  SigningCapability,
  SigningPurpose,
} from "./types";

const secpCapabilities = new Set<SigningCapability>(["message", "transaction"]);
const sphincsCapabilities = new Set<SigningCapability>(["transaction"]);

export class LocalMnemonicSigningBackend implements ExportableSigningBackend {
  get capabilities(): ReadonlySet<SigningCapability> {
    return this.account.algorithm === SPHINCS_ALGORITHM ? sphincsCapabilities : secpCapabilities;
  }

  private assertExperimentalTestnet(client: Client): void {
    if (this.account.algorithm === SPHINCS_ALGORITHM && client.addressPrefix !== "ckt") {
      throw new LocalizedError("sphincsTestnetOnly", "Experimental SPHINCS+ accounts are testnet only");
    }
  }

  constructor(
    readonly account: AccountDescriptor,
    private readonly unlock: (
      purpose: WalletAuthenticationPurpose,
      signal?: AbortSignal,
    ) => Promise<string>,
    private readonly request?: {
      signal: AbortSignal;
      validate: () => void;
    },
  ) {}

  forRequest(signal: AbortSignal, validate: () => void): LocalMnemonicSigningBackend {
    return new LocalMnemonicSigningBackend(this.account, this.unlock, {
      signal,
      validate,
    });
  }

  getReadOnlySigner(client: Client): Signer {
    this.assertExperimentalTestnet(client);
    if (this.account.algorithm === SPHINCS_ALGORITHM) {
      return new SignerCkbSphincs(client, {
        publicKey: this.account.publicKey,
        deployment: SPHINCS_LOCK_TESTNET,
      });
    }
    return new SignerCkbPublicKey(client, this.account.publicKey);
  }

  async withSigner<T>(
    client: Client,
    purpose: SigningPurpose,
    operation: (signer: Signer) => Promise<T>,
  ): Promise<T> {
    this.assertRequestValid();
    this.assertExperimentalTestnet(client);
    if (!this.capabilities.has(purpose)) {
      throw new LocalizedError("sphincsMessageUnsupported", "SPHINCS+ message signing is not supported");
    }
    const mnemonic = await this.unlock(
      purpose === "message" ? "signMessage" : "signTransaction",
      this.request?.signal,
    );
    this.assertRequestValid();
    const { account, privateKey } = deriveAccount(mnemonic, this.account.algorithm);
    try {
      if (account.publicKey !== this.account.publicKey) {
        throw new LocalizedError(
          "mnemonicMismatch",
          "The mnemonic does not match this account",
        );
      }
      this.assertRequestValid();
      const signer = this.account.algorithm === SPHINCS_ALGORITHM
        ? new SignerCkbSphincs(client, {
            publicKey: account.publicKey,
            deployment: SPHINCS_LOCK_TESTNET,
            signDigest: async (digest) => {
              const { secureRandomBytes } = await import("./cryptoProvider");
              this.assertRequestValid();
              const extraEntropy = secureRandomBytes(16);
              try {
                return slh_dsa_sha2_128s.sign(digest, privateKey, { extraEntropy });
              } finally {
                extraEntropy.fill(0);
              }
            },
          })
        : new SignerCkbPrivateKey(client, privateKey);
      const result = await operation(signer);
      this.assertRequestValid();
      return result;
    } finally {
      privateKey.fill(0);
    }
  }

  async exportMnemonic(): Promise<string> {
    this.assertRequestValid();
    const mnemonic = await this.unlock("viewMnemonic", this.request?.signal);
    this.assertRequestValid();
    return mnemonic;
  }

  async exportPrivateKey(): Promise<string> {
    this.assertRequestValid();
    if (this.account.algorithm === SPHINCS_ALGORITHM) {
      throw new LocalizedError("sphincsBackupOnly", "Back up this account with its mnemonic");
    }
    const mnemonic = await this.unlock("viewPrivateKey", this.request?.signal);
    this.assertRequestValid();
    const { privateKey } = deriveAccount(mnemonic);
    try {
      return hexFrom(privateKey);
    } finally {
      privateKey.fill(0);
    }
  }

  private assertRequestValid(): void {
    this.request?.signal.throwIfAborted();
    this.request?.validate();
  }
}
