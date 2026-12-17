import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SPHINCS_ALGORITHM } from "../wallet/types";
import { OnboardingScreen } from "./OnboardingScreen";

const { generateMnemonic, persistWallet, persistFirstMnemonicWallet, states } = vi.hoisted(() => ({
  generateMnemonic: vi.fn(async () => "test mnemonic"),
  persistWallet: vi.fn(async () => ({ activeWalletId: "new", wallets: [] })),
  persistFirstMnemonicWallet: vi.fn(async () => ({ activeWalletId: "new", wallets: [] })),
  states: { slots: [] as unknown[], index: 0 },
}));

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: () => {},
  useState: (initial: unknown) => {
    const index = states.index++;
    if (index >= states.slots.length) states.slots[index] = initial;
    return [states.slots[index], (value: unknown) => { states.slots[index] = value; }];
  },
}));
vi.mock("react-native", () => ({ ScrollView: "ScrollView", View: "View" }));
vi.mock("react-native-paper", () => ({
  ActivityIndicator: "ActivityIndicator",
  Card: Object.assign(() => null, { Content: "CardContent" }),
  Chip: "Chip", HelperText: "HelperText", Icon: "Icon", List: {}, Button: "Button", Switch: "Switch",
  Text: "Text", useTheme: () => ({ colors: {} }),
}));
vi.mock("react-native-keyboard-controller", () => ({ KeyboardAwareScrollView: "KeyboardAwareScrollView" }));
vi.mock("../components/KhieIcon", () => ({ KhieIcon: "KhieIcon" }));
vi.mock("../i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../wallet/derivation", () => ({ assertValidMnemonic: (value: string) => value }));
vi.mock("../wallet/walletService", () => ({ generateMnemonic, persistWallet, persistFirstMnemonicWallet }));
vi.mock("../wallet/mnemonicChallenge", () => ({ createMnemonicChallenges: () => [{ position: 1, answer: "test", options: ["test", "other"] }] }));
vi.mock("./components", () => ({
  BackButton: "BackButton", LinkButton: "LinkButton", PrimaryButton: "PrimaryButton",
  SecondaryButton: "SecondaryButton", WalletTextInput: "WalletTextInput",
}));
vi.mock("./navigation", () => ({ LanguageMenu: "LanguageMenu" }));
vi.mock("./styles", () => ({ styles: {} }));
vi.mock("./TrustDeviceScreen", () => ({ TrustWalletBanner: "TrustWalletBanner", TrustWalletPicker: "TrustWalletPicker" }));

type Props = {
  children?: ReactNode;
  label?: string;
  onPress?: () => void;
  onChangeText?: (value: string) => void;
  accessibilityRole?: string;
};
function elements(node: ReactNode): Props[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Props>(node)) return [];
  return [node.props, ...elements(node.props.children)];
}
function press(node: ReactNode, label: string) {
  const action = elements(node).find((props) => props.label === label)?.onPress;
  expect(action).toBeTypeOf("function");
  action?.();
}

describe("wallet onboarding options", () => {
  let mode: Parameters<typeof OnboardingScreen>[0]["mode"];
  const vault = { canUseBiometrics: () => false } as Parameters<typeof OnboardingScreen>[0]["vault"];
  beforeEach(() => {
    mode = "start";
    states.slots = [];
    generateMnemonic.mockClear();
    persistWallet.mockClear();
    persistFirstMnemonicWallet.mockClear();
  });
  const render = (onCancel?: () => void, hasMasterPassword = true) => {
    states.index = 0;
    return OnboardingScreen({
      mode, vault, hasMasterPassword,
      onUnlockMasterPassword: async () => ({ kind: "password", value: "test" }),
      onMode: (next) => { mode = next; },
      onComplete: vi.fn(), onConnectTrust: vi.fn(), onError: vi.fn(), onCancel,
    });
  };
  it.each([false, true])("offers the same normal and testnet wallet actions (adding=%s)", (adding) => {
    const tree = render(adding ? () => {} : undefined);
    expect(elements(tree).flatMap(({ label }) => label ? [label] : [])).toEqual([
      "createWallet", "restoreWallet", "connectTrustWallet", "sphincsCreate", "sphincsRestore",
    ]);
    expect(elements(tree).find(({ children }) => children === "sphincsOnboardingTitle")?.accessibilityRole)
      .toBe("header");
    expect(elements(tree).map(({ children }) => children)).toContain("sphincsOnboardingDescription");
  });
  it("routes each create button to its own mnemonic algorithm", async () => {
    press(render(), "sphincsCreate");
    await Promise.resolve();
    expect(mode).toBe("create");
    expect(elements(render()).map(({ children }) => children)).toContain("sphincsRecoveryHint");
    expect(generateMnemonic).toHaveBeenLastCalledWith(SPHINCS_ALGORITHM);
    mode = "start";
    press(render(), "createWallet");
    expect(generateMnemonic).toHaveBeenLastCalledWith("secp256k1");
  });
  it("uses the chosen account type when restoring, even after switching options", async () => {
    for (const [button, algorithm] of [["sphincsRestore", SPHINCS_ALGORITHM], ["restoreWallet", "secp256k1"]] as const) {
      mode = "start";
      press(render(), button);
      expect(mode).toBe("restore");
      const labels = elements(render()).map(({ children }) => children);
      expect(labels).toContain("enterMnemonic");
      expect(labels.includes("sphincsRestoreHint")).toBe(algorithm === SPHINCS_ALGORITHM);
      expect(labels).not.toContain("sphincsRecoveryHint");
      const input = elements(render()).find(({ label }) => label === "mnemonic");
      input?.onChangeText?.("test mnemonic");
      press(render(), "restore");
      await Promise.resolve();
      expect(persistWallet).toHaveBeenLastCalledWith(vault, "test mnemonic", { kind: "password", value: "test" }, algorithm);
      await new Promise<void>((resolve) => queueMicrotask(resolve));
    }
  });
  it("opens the focused testnet setup and keeps its origin on Back", async () => {
    mode = "sphincs";
    const cancel = vi.fn();
    expect(elements(render(cancel)).flatMap(({ label }) => label ? [label] : []))
      .toEqual(["sphincsCreate", "sphincsRestore"]);
    press(render(cancel), "sphincsCreate");
    await Promise.resolve();
    const buttons = elements(render(cancel)).filter(({ onPress }) => onPress);
    buttons.find(({ label }) => label === undefined)?.onPress?.();
    expect(mode).toBe("sphincs");
    elements(render(cancel)).find(({ onPress, label }) => onPress && !label)?.onPress?.();
    expect(cancel).toHaveBeenCalledOnce();
  });
  it("passes SPHINCS+ through first-wallet mnemonic verification and password setup", async () => {
    const first = () => render(undefined, false);
    press(first(), "sphincsCreate");
    await Promise.resolve();
    press(first(), "continueToVerification");
    elements(first()).find(({ children, onPress }) => children === "test" && onPress)?.onPress?.();
    expect(mode).toBe("password");
    for (const label of ["walletPassword", "confirmWalletPassword"]) {
      elements(first()).find((props) => props.label === label)?.onChangeText?.("test-only-password");
    }
    press(first(), "saveWallet");
    expect(persistFirstMnemonicWallet).toHaveBeenCalledWith(vault, "test mnemonic", "test-only-password", false, SPHINCS_ALGORITHM);
    expect(persistWallet).not.toHaveBeenCalled();
  });
});
