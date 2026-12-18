// Backend identity scopes signing notices to one activation of the wallet.
export type WalletNotice<Wallet> = string | {
  message: string;
  wallet: Wallet;
};

export function visibleWalletNotice<Wallet>(
  notice: WalletNotice<Wallet> | undefined,
  wallet: Wallet | undefined,
): string | undefined {
  if (typeof notice === "string") return notice;
  return notice && notice.wallet === wallet ? notice.message : undefined;
}
