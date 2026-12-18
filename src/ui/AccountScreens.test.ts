import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { CKB_DERIVATION_PATH, type MnemonicWalletProfile } from "../wallet/types";
import type { Signer } from "@ckb-ccc/core";
import { HomeScreen, ReceiveScreen, SendScreen } from "./AccountScreens";

const renderHarness = vi.hoisted(() => ({
  receiveAddress: undefined as { signer: Signer; address?: string } | undefined,
  receiveState: false,
}));

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: (initial: unknown) => [renderHarness.receiveState ? renderHarness.receiveAddress : initial, vi.fn()],
  useEffect: () => {},
  useCallback: (callback: unknown) => callback,
  useRef: (current: unknown) => ({ current }),
}));
vi.mock("react-native", () => ({ Linking: {}, ScrollView: "ScrollView", View: "View", useWindowDimensions: () => ({ width: 360 }) }));
vi.mock("react-native-paper", () => ({
  ActivityIndicator: "ActivityIndicator", Button: "Button", Card: Object.assign(() => null, { Actions: "Actions", Content: "Content", Title: "Title" }),
  HelperText: "HelperText", Icon: "Icon", IconButton: "IconButton", SegmentedButtons: "SegmentedButtons",
  Text: "Text", TextInput: { Icon: "TextInputIcon" }, useTheme: () => ({ colors: {} }),
}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("react-native-keyboard-controller", () => ({ KeyboardAwareScrollView: "KeyboardAwareScrollView" }));
vi.mock("../components/CryptapeIcon", () => ({ CryptapeIcon: "CryptapeIcon" }));
vi.mock("../components/InfoCard", () => ({ InfoCard: "InfoCard" }));
vi.mock("../components/RecommendedAppIcon", () => ({ RecommendedAppIcon: "RecommendedAppIcon" }));
vi.mock("../i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../khie/TransactionApprovalDetails", () => ({ TransactionApprovalDetails: "TransactionApprovalDetails" }));
vi.mock("./components", () => ({
  BackButton: "BackButton", FloatingLabelTextInput: "FloatingLabelTextInput", QuietQrCode: "QuietQrCode",
  errorMessage: vi.fn(), useAppDialog: vi.fn(),
}));
vi.mock("./navigation", () => ({ WalletMenu: "WalletMenu", walletLabel: vi.fn() }));
vi.mock("./styles", () => ({ styles: {} }));

type ElementProps = {
  children?: ReactNode; onPress?: () => void;
  accessibilityRole?: string;
  value?: string; address?: string;
};
function flatten(node: ReactNode): ElementProps[] {
  if (Array.isArray(node)) return node.flatMap(flatten);
  return isValidElement<ElementProps>(node) ? [node.props, ...flatten(node.props.children)] : [];
}
const existing: MnemonicWalletProfile = {
  id: "existing", kind: "mnemonic", version: 5, createdAt: "",
  derivationPath: CKB_DERIVATION_PATH, publicKey: "0x00",
};

describe("HomeScreen post-quantum setup prompt", () => {
  const render = (sphincsNotice?: Parameters<typeof HomeScreen>[0]["sphincsNotice"]) =>
    flatten(HomeScreen({ network: "mainnet", profile: existing, wallets: [existing], onSelectWallet: vi.fn(), onNavigate: vi.fn(), sphincsNotice }));

  it("renders the eligible prompt and wires both buttons", () => {
    const onSetUp = vi.fn(), onDismiss = vi.fn();
    const ui = render({ onSetUp, onDismiss });
    const labels = ui.flatMap(({ children }) => typeof children === "string" ? [children] : []);
    expect(labels.filter((label) => [
      "ckbMainnet", "receive", "send", "sphincsNoticeTitle", "sphincsNoticeDescription",
      "sphincsNoticeDismiss", "sphincsNoticeSetUp", "recommendedApps",
    ].includes(label))).toEqual([
      "ckbMainnet", "receive", "send", "sphincsNoticeTitle", "sphincsNoticeDescription",
      "sphincsNoticeDismiss", "sphincsNoticeSetUp", "recommendedApps",
    ]);
    expect(ui.find(({ children }) => children === "sphincsNoticeTitle")?.accessibilityRole).toBe("header");
    ui.find(({ children }) => children === "sphincsNoticeSetUp")?.onPress?.();
    expect(onSetUp).toHaveBeenCalledOnce();
    expect(onDismiss).not.toHaveBeenCalled();
    ui.find(({ children }) => children === "sphincsNoticeDismiss")?.onPress?.();
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("omits the prompt when no notice is provided", () => {
    expect(render().some(({ children }) => children === "sphincsNoticeTitle")).toBe(false);
  });
});


describe("SendScreen network cue", () => {
  it.each([
    ["mainnet", true, "ckbMainnet"],
    ["testnet", true, "ckbTestnet"],
    ["mainnet", false, undefined],
    ["testnet", false, undefined],
  ] as const)("labels only the selected SPHINCS+ network (%s, %s)", (network, isSphincs, expected) => {
    const labels = flatten(SendScreen({
      network, isSphincs, onBack: vi.fn(), onScanAddress: vi.fn(), onScannedAddressConsumed: vi.fn(),
    })).map(({ children }) => children);
    expect(labels).toContain("sendCkb");
    expect(labels.filter((label) => label === "ckbMainnet" || label === "ckbTestnet")).toEqual(expected ? [expected] : []);
  });
});


describe("ReceiveScreen network changes", () => {
  it("does not display or copy the old testnet address beneath the new mainnet label", () => {
    const oldSigner = {} as Signer, newSigner = {} as Signer;
    const testnetAddress = "ckt1-synthetic";
    renderHarness.receiveAddress = { signer: oldSigner, address: testnetAddress };
    renderHarness.receiveState = true;
    try {
      const render = (network: "mainnet" | "testnet", signer: Signer) =>
        flatten(ReceiveScreen({ signer, network, isSphincs: true, onBack: vi.fn() }));
      const old = render("testnet", oldSigner);
      expect(old.some(({ children }) => children === "ckbTestnet")).toBe(true);
      expect(old.some(({ value }) => value === testnetAddress)).toBe(true);
      expect(old.some(({ address }) => address === testnetAddress)).toBe(true);
      const next = render("mainnet", newSigner);
      expect(next.some(({ children }) => children === "ckbMainnet")).toBe(true);
      expect(next.some(({ value, address }) => value === testnetAddress || address === testnetAddress)).toBe(false);
    } finally {
      renderHarness.receiveState = false;
      renderHarness.receiveAddress = undefined;
    }
  });
});
