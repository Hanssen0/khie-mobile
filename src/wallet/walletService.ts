import type { WalletCredential, WalletVault } from "../storage/walletVault";
import { secureRandomBytes } from "./cryptoProvider";
import { assertValidMnemonic, deriveAccount, mnemonicFromEntropy } from "./derivation";
import { assertWalletPassword } from "./password";
import { SPHINCS_ALGORITHM, type MnemonicAlgorithm, type WalletState } from "./types";

export async function generateMnemonic(
  algorithm: MnemonicAlgorithm = "secp256k1",
): Promise<string> {
  const entropy = secureRandomBytes(algorithm === SPHINCS_ALGORITHM ? 32 : 16);
  try {
    return mnemonicFromEntropy(entropy);
  } finally {
    entropy.fill(0);
  }
}

export async function persistWallet(
  vault: WalletVault,
  mnemonicValue: string,
  credential: WalletCredential,
  algorithm: MnemonicAlgorithm = "secp256k1",
): Promise<WalletState> {
  const mnemonic = assertValidMnemonic(mnemonicValue);
  const { account, privateKey } = deriveAccount(mnemonic, algorithm);
  privateKey.fill(0);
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
  const { account, privateKey } = deriveAccount(mnemonic, algorithm);
  privateKey.fill(0);
  return vault.save(
    account,
    mnemonic,
    { kind: "password", value: password },
    { biometricUnlock },
  );
}
