import {
  SignerCkbPrivateKey,
  SignerCkbPublicKey,
  hexFrom,
  type Bytes,
  type Client,
  type Signer,
} from "@ckb-ccc/core";

import { sphincsLock } from "@ckb-ccc/sphincs-lock";

import { LocalizedError } from "../errors";
import type { WalletAuthenticationPurpose } from "../storage/walletVault";
import { SPHINCS_ALGORITHM } from "./types";
import { signSphincsDigest } from "./sphincsBackend";
import { deriveAccount } from "./derivation";
import type {
  AccountDescriptor,
  ExportableSigningBackend,
  SigningCapability,
  SigningPurpose,
} from "./types";

const sphincsParameterSet = "sha2-128s";

class SphincsDigestSigner extends sphincsLock.SignerPublicKey {
  constructor(
    client: Client,
    publicKey: string,
    private readonly signLocally: (digest: Bytes) => Promise<string>,
  ) {
    super(client, { publicKey, parameterSet: sphincsParameterSet });
  }

  protected override signDigest(digest: Bytes): Promise<string> {
    return this.signLocally(digest);
  }
}

const secpCapabilities = new Set<SigningCapability>(["message", "transaction"]);
const sphincsCapabilities = new Set<SigningCapability>(["transaction"]);

export class LocalMnemonicSigningBackend implements ExportableSigningBackend {
  get capabilities(): ReadonlySet<SigningCapability> {
    return this.account.algorithm === SPHINCS_ALGORITHM ? sphincsCapabilities : secpCapabilities;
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
    private readonly onSphincsSigning?: (active: boolean) => void,
  ) {}

  forRequest(signal: AbortSignal, validate: () => void): LocalMnemonicSigningBackend {
    return new LocalMnemonicSigningBackend(
      this.account, this.unlock, { signal, validate }, this.onSphincsSigning,
    );
  }

  getReadOnlySigner(client: Client): Signer {
    if (this.account.algorithm === SPHINCS_ALGORITHM) {
      return new sphincsLock.SignerPublicKey(client, {
        publicKey: this.account.publicKey,
        parameterSet: sphincsParameterSet,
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
    if (!this.capabilities.has(purpose)) {
      throw new LocalizedError("sphincsMessageUnsupported", "SPHINCS+ message signing is not supported");
    }
    let mnemonic = await this.unlock(
      purpose === "message" ? "signMessage" : "signTransaction",
      this.request?.signal,
    );
    this.assertRequestValid();
    if (this.account.algorithm === SPHINCS_ALGORITHM) {
      const signer = new SphincsDigestSigner(client, this.account.publicKey, async (digest) => {
        this.assertRequestValid();
        if (!mnemonic) throw new Error("Signing session ended");
        this.onSphincsSigning?.(true);
        try {
          const signature = await signSphincsDigest(mnemonic, this.account.publicKey, digest);
          this.assertRequestValid();
          if (signature === null) {
            throw new LocalizedError("mnemonicMismatch", "The mnemonic does not match this account");
          }
          return signature;
        } finally {
          this.onSphincsSigning?.(false);
        }
      });
      try {
        const result = await operation(signer);
        this.assertRequestValid();
        return result;
      } finally {
        mnemonic = "";
      }
    }
    const { account, privateKey } = deriveAccount(mnemonic);
    try {
      if (account.publicKey !== this.account.publicKey) {
        throw new LocalizedError(
          "mnemonicMismatch",
          "The mnemonic does not match this account",
        );
      }
      this.assertRequestValid();
      const result = await operation(new SignerCkbPrivateKey(client, privateKey));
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
