import { describe, expect, it } from "vitest";

import { visibleWalletNotice } from "./walletNotice";

describe("wallet notices", () => {
  it("only shows a signing notice for the backend that rejected the request", () => {
    const sphincs = {};
    const standard = {};
    const anotherSphincs = {};
    const notice = { message: "Off-chain signing unsupported", wallet: sphincs };

    expect(visibleWalletNotice(notice, sphincs)).toBe(notice.message);
    expect(visibleWalletNotice(notice, standard)).toBeUndefined();
    expect(visibleWalletNotice(notice, anotherSphincs)).toBeUndefined();
    expect(visibleWalletNotice(notice, undefined)).toBeUndefined();
    // Returning to the same wallet profile creates a new backend.
    expect(visibleWalletNotice(notice, {})).toBeUndefined();
  });

  it("does not scope ordinary notices or change dismissal", () => {
    const message = "RPC URLs saved";
    expect(visibleWalletNotice(message, {})).toBe(message);
    expect(visibleWalletNotice(message, undefined)).toBe(message);
    expect(visibleWalletNotice(undefined, {})).toBeUndefined();
  });
});
