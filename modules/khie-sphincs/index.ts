import { requireOptionalNativeModule } from "expo";

type NativeSphincs = {
  derivePublicKey(mnemonic: string, derivationPath: string): Promise<string>;
  signDigest(
    mnemonic: string,
    derivationPath: string,
    expectedPublicKey: string,
    digest: string,
  ): Promise<string | null>;
};

export default function requireNativeSphincs(): NativeSphincs {
  const nativeModule = requireOptionalNativeModule<NativeSphincs>("KhieSphincs");
  if (!nativeModule) {
    throw new Error("Native post-quantum signing is unavailable. Rebuild and reinstall the Khie Android app.");
  }
  return nativeModule;
}
