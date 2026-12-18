import * as SecureStore from "expo-secure-store";

import { isExperimentalSphincs, type WalletProfile } from "../wallet/types";

const NOTICE_DISMISSED_KEY = "khie.onboarding.sphincs.dismissed.v1";

export function shouldShowSphincsNotice(
  wallets: readonly WalletProfile[],
  dismissed: boolean | undefined,
): boolean {
  return dismissed === false && wallets.length > 0 && !wallets.some(isExperimentalSphincs);
}

export async function loadSphincsNoticeDismissal(): Promise<boolean> {
  return await SecureStore.getItemAsync(NOTICE_DISMISSED_KEY) === "true";
}

export async function saveSphincsNoticeDismissal(): Promise<true> {
  await SecureStore.setItemAsync(NOTICE_DISMISSED_KEY, "true");
  return true;
}
