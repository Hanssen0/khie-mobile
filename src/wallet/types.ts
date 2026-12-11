import type { Client, Signer } from "@ckb-ccc/core";

export const CKB_DERIVATION_PATH = "m/44'/309'/0'/0/0";

export const SPHINCS_ALGORITHM = "slh-dsa-sha2-128s" as const;
export const SPHINCS_DERIVATION_PATH = "khie/ckb/slh-dsa-sha2-128s/v1" as const;
export type MnemonicAlgorithm = "secp256k1" | typeof SPHINCS_ALGORITHM;

export type Network = "testnet" | "mainnet";
export type SigningCapability = "message" | "transaction";

export type AccountDescriptor = {
  derivationPath: typeof CKB_DERIVATION_PATH | typeof SPHINCS_DERIVATION_PATH;
  publicKey: string;
  algorithm?: typeof SPHINCS_ALGORITHM;
};

export type SigningAccountDescriptor = {
  derivationPath?: AccountDescriptor["derivationPath"];
  publicKey: string;
  algorithm?: AccountDescriptor["algorithm"];
};

export type MnemonicWalletProfile = AccountDescriptor & {
  id: string;
  createdAt: string;
  kind: "mnemonic";
  version: 5;
};

export type CryptapeTrustWalletProfile = {
  id: string;
  createdAt: string;
  deviceId: string;
  kind: "cryptape-trust";
  name: string;
  publicKey?: string;
  version: 5;
};

export type WalletProfile = MnemonicWalletProfile | CryptapeTrustWalletProfile;

export type WalletState = {
  biometricUnlock: boolean;
  masterPasswordSet: boolean;
  selectedWalletId?: string;
  wallets: WalletProfile[];
  version: 5;
};

export type SigningPurpose = "message" | "transaction";

export interface SigningBackend {
  readonly account: SigningAccountDescriptor;
  readonly capabilities: ReadonlySet<SigningCapability>;
  forRequest(signal: AbortSignal, validate: () => void): SigningBackend;
  getReadOnlySigner(client: Client): Signer;
  withSigner<T>(
    client: Client,
    purpose: SigningPurpose,
    operation: (signer: Signer) => Promise<T>,
  ): Promise<T>;
}

export interface ExportableSigningBackend extends SigningBackend {
  exportMnemonic(): Promise<string>;
  exportPrivateKey(): Promise<string>;
}

export function isExperimentalSphincs(profile: WalletProfile | undefined): boolean {
  return profile?.kind === "mnemonic" && profile.algorithm === SPHINCS_ALGORITHM;
}
