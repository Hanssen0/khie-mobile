import type { WalletCredential, WalletVault } from "../storage/walletVault";
import { secureRandomBytes } from "./cryptoProvider";
import { assertValidMnemonic, deriveAccount, mnemonicFromEntropy } from "./derivation";
import { deriveSphincsPublicKey } from "./sphincsBackend";
import { assertWalletPassword } from "./password";
import { SPHINCS_ALGORITHM, SPHINCS_DERIVATION_PATH, type AccountDescriptor, type MnemonicAlgorithm, type WalletState } from "./types";

export function generateMnemonic(
  algorithm: MnemonicAlgorithm = "secp256k1",
): string {
  const entropy = secureRandomBytes(algorithm === SPHINCS_ALGORITHM ? 32 : 16);
  try {
    return mnemonicFromEntropy(entropy);
  } finally {
    entropy.fill(0);
  }
}

async function deriveDescriptor(mnemonic: string, algorithm: MnemonicAlgorithm): Promise<AccountDescriptor> {
  if (algorithm === SPHINCS_ALGORITHM) {
    return {
      algorithm,
      derivationPath: SPHINCS_DERIVATION_PATH,
      publicKey: await deriveSphincsPublicKey(mnemonic),
    };
  }
  const { account, privateKey } = deriveAccount(mnemonic);
  privateKey.fill(0);
  return account;
}

export async function persistWallet(
  vault: WalletVault,
  mnemonicValue: string,
  credential: WalletCredential,
  algorithm: MnemonicAlgorithm = "secp256k1",
): Promise<WalletState> {
  const mnemonic = assertValidMnemonic(mnemonicValue);
  const account = await deriveDescriptor(mnemonic, algorithm);
  return vault.save(account, mnemonic, credential);
}

export async function persistFirstMnemonicWallet(
  vault: WalletVault,
  mnemonicValue: string,
  passwordValue: string,
  biometricUnlock: boolean,
  algorithm: MnemonicAlgorithm = "secp256k1",
): Promise<WalletState> {
  const mnemonic = assertValidMnemonic(mnemonicValue);
  const password = assertWalletPassword(passwordValue);
  const account = await deriveDescriptor(mnemonic, algorithm);
  return vault.save(
    account,
    mnemonic,
    { kind: "password", value: password },
    { biometricUnlock },
  );
}
