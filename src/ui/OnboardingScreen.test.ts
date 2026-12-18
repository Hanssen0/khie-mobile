import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SPHINCS_ALGORITHM } from "../wallet/types";
import { OnboardingScreen } from "./OnboardingScreen";

const { generateMnemonic, persistWallet, persistFirstMnemonicWallet, states } = vi.hoisted(() => ({
  generateMnemonic: vi.fn((algorithm: string) => algorithm === "secp256k1" ? "test mnemonic" : "test post-quantum"),
  persistWallet: vi.fn(async () => ({ activeWalletId: "new", wallets: [] })),
  persistFirstMnemonicWallet: vi.fn(async () => ({ activeWalletId: "new", wallets: [] })),
  states: { slots: [] as unknown[], index: 0, fontScale: 1, effects: [] as (() => void)[] },
}));

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: (effect: () => void) => { states.effects.push(effect); },
  useState: (initial: unknown) => {
    const index = states.index++;
    if (index >= states.slots.length) states.slots[index] = initial;
    return [states.slots[index], (value: unknown) => { states.slots[index] = value; }];
  },
}));
vi.mock("react-native", () => ({ BackHandler: { addEventListener: () => ({ remove: () => {} }) }, ScrollView: "ScrollView", View: "View", useWindowDimensions: () => ({ fontScale: states.fontScale }) }));
vi.mock("react-native-paper", () => ({
  ActivityIndicator: "ActivityIndicator",
  Card: Object.assign(() => null, { Content: "CardContent" }),
  Chip: "Chip", HelperText: "HelperText", Icon: "Icon", List: {}, Button: "Button", SegmentedButtons: "SegmentedButtons", TouchableRipple: "TouchableRipple", Switch: "Switch",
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
  onValueChange?: (value: string) => void;
  buttons?: { showSelectedCheck?: boolean }[];
  value?: string;
  accessibilityRole?: string;
  accessibilityLabel?: string;
  "aria-checked"?: boolean;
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
    states.fontScale = 1;
    generateMnemonic.mockClear();
    persistWallet.mockClear();
    persistFirstMnemonicWallet.mockClear();
  });
  const render = (onCancel?: () => void, hasMasterPassword = true) => {
    states.index = 0;
    states.effects = [];
    return OnboardingScreen({
      mode, vault, hasMasterPassword,
      onUnlockMasterPassword: async () => ({ kind: "password", value: "test" }),
      onMode: (next) => { mode = next; },
      onComplete: vi.fn(), onConnectTrust: vi.fn(), onError: vi.fn(), onCancel,
    });
  };
  const selector = (tree: ReactNode) => {
    const control = elements(tree).find(({ onValueChange }) => onValueChange);
    expect(control?.onValueChange).toBeTypeOf("function");
    expect(control?.buttons?.map(({ showSelectedCheck }) => showSelectedCheck)).toEqual([true, true]);
    return control!;
  };
  const back = (tree: ReactNode) => {
    const action = elements(tree).find(({ onPress, label }) => onPress && !label)?.onPress;
    expect(action).toBeTypeOf("function");
    action?.();
  };
  it.each([false, true])("keeps the landing to standard entry points (adding=%s)", (adding) => {
    const ui = elements(render(adding ? () => {} : undefined));
    expect(ui.flatMap(({ label }) => label ? [label] : [])).toEqual([
      "createWallet", "restoreWallet", "connectTrustWallet",
    ]);
    expect(ui.some(({ onValueChange }) => onValueChange)).toBe(false);
  });
  it("opens the existing backup step immediately, replaces the whole draft on switch, and resets on re-entry", () => {
    press(render(), "createWallet");
    expect(mode).toBe("create");
    expect(selector(render()).value).toBe("secp256k1");
    expect(elements(render())).toContainEqual(expect.objectContaining({ children: "backupMnemonic", accessibilityRole: "header" }));
    expect(generateMnemonic).toHaveBeenCalledExactlyOnceWith("secp256k1");
    const showsWord = (text: string) => elements(render()).some(({ children }) =>
      Array.isArray(children) && children.every((value) => typeof value === "string" || typeof value === "number") && children.join("") === text,
    );
    expect(showsWord("2. mnemonic")).toBe(true);
    selector(render()).onValueChange?.(SPHINCS_ALGORITHM);
    expect(mode).toBe("create");
    expect(selector(render()).value).toBe(SPHINCS_ALGORITHM);
    expect(generateMnemonic).toHaveBeenLastCalledWith(SPHINCS_ALGORITHM);
    const switched = elements(render()).map(({ children }) => children);
    expect(showsWord("2. post-quantum")).toBe(true);
    expect(showsWord("2. mnemonic")).toBe(false);
    expect(switched).toContain("sphincsRecoveryHint");
    back(render());
    expect(mode).toBe("start");
    press(render(), "createWallet");
    expect(mode).toBe("create");
    expect(selector(render()).value).toBe("secp256k1");
  });
  it.each([SPHINCS_ALGORITHM, "secp256k1"] as const)("keeps the entered mnemonic and submits the selected %s restore type", async (algorithm) => {
    press(render(), "restoreWallet");
    expect(mode).toBe("restore");
    expect(selector(render()).value).toBe("secp256k1");
    const input = () => elements(render()).find(({ label }) => label === "mnemonic");
    input()?.onChangeText?.("test mnemonic");
    selector(render()).onValueChange?.(SPHINCS_ALGORITHM);
    expect(selector(render()).value).toBe(SPHINCS_ALGORITHM);
    expect(input()?.value).toBe("test mnemonic");
    if (algorithm === "secp256k1") selector(render()).onValueChange?.(algorithm);
    expect(selector(render()).value).toBe(algorithm);
    expect(input()?.value).toBe("test mnemonic");
    const labels = elements(render()).map(({ children }) => children);
    expect(labels).toContain("enterMnemonic");
    expect(labels.includes("sphincsRestoreHint")).toBe(algorithm === SPHINCS_ALGORITHM);
    press(render(), "restore");
    await Promise.resolve();
    expect(persistWallet).toHaveBeenCalledExactlyOnceWith(vault, "test mnemonic", { kind: "password", value: "test" }, algorithm);
    expect(generateMnemonic).not.toHaveBeenCalled();
  });
  it("starts a fresh standard Restore after leaving the previous draft", () => {
    press(render(), "restoreWallet");
    elements(render()).find(({ label }) => label === "mnemonic")?.onChangeText?.("test mnemonic");
    selector(render()).onValueChange?.(SPHINCS_ALGORITHM);
    back(render());
    expect(mode).toBe("start");
    press(render(), "restoreWallet");
    expect(selector(render()).value).toBe("secp256k1");
    expect(elements(render()).find(({ label }) => label === "mnemonic")?.value).toBe("");
  });
  it.each(["createWallet", "restoreWallet"] as const)("uses full-width radio options with large text on %s", (entry) => {
    states.fontScale = 2;
    press(render(), entry);
    const options = elements(render());
    expect(options).toContainEqual(expect.objectContaining({ accessibilityRole: "radiogroup" }));
    expect(options.some(({ buttons }) => buttons)).toBe(false);
    const radios = () => elements(render()).filter(({ accessibilityRole }) => accessibilityRole === "radio");
    expect(radios().map((radio) => [radio.accessibilityLabel, radio["aria-checked"]])).toEqual([
      ["standardWalletType", true],
      ["postQuantumWalletType", false],
    ]);
    radios()[1]?.onPress?.();
    expect(radios().map((radio) => radio["aria-checked"])).toEqual([false, true]);
  });
  it("opens the home shortcut directly at post-quantum backup and cancels back home", () => {
    mode = "sphincs";
    const cancel = vi.fn();
    render(cancel);
    states.effects.forEach((effect) => effect());
    expect(mode).toBe("create");
    expect(selector(render(cancel)).value).toBe(SPHINCS_ALGORITHM);
    expect(generateMnemonic).toHaveBeenCalledExactlyOnceWith(SPHINCS_ALGORITHM);
    back(render(cancel));
    expect(cancel).toHaveBeenCalledOnce();
  });
  it.each(["secp256k1", SPHINCS_ALGORITHM] as const)("keeps the generated %s type through first-password save", async (algorithm) => {
    const first = () => render(undefined, false);
    press(first(), "createWallet");
    if (algorithm === SPHINCS_ALGORITHM) selector(first()).onValueChange?.(algorithm);
    expect(generateMnemonic).toHaveBeenLastCalledWith(algorithm);
    expect(elements(first()).some(({ children }) => children === "sphincsRecoveryHint")).toBe(algorithm === SPHINCS_ALGORITHM);
    press(first(), "continueToVerification");
    elements(first()).find(({ children, onPress }) => children === "test" && onPress)?.onPress?.();
    expect(mode).toBe("password");
    for (const label of ["walletPassword", "confirmWalletPassword"]) {
      elements(first()).find((props) => props.label === label)?.onChangeText?.("test-only-password");
    }
    press(first(), "saveWallet");
    expect(persistFirstMnemonicWallet).toHaveBeenCalledWith(vault, algorithm === SPHINCS_ALGORITHM ? "test post-quantum" : "test mnemonic", "test-only-password", false, algorithm);
    expect(persistWallet).not.toHaveBeenCalled();
  });

  it.each(["secp256k1", SPHINCS_ALGORITHM] as const)("keeps the submitted %s restore type through first-password save", async (algorithm) => {
    const first = () => render(undefined, false);
    press(first(), "restoreWallet");
    if (algorithm === SPHINCS_ALGORITHM) selector(first()).onValueChange?.(algorithm);
    elements(first()).find(({ label }) => label === "mnemonic")?.onChangeText?.("test mnemonic");
    press(first(), "restore");
    expect(mode).toBe("password");
    for (const label of ["walletPassword", "confirmWalletPassword"]) {
      elements(first()).find((props) => props.label === label)?.onChangeText?.("test-only-password");
    }
    press(first(), "saveWallet");
    expect(persistFirstMnemonicWallet).toHaveBeenCalledExactlyOnceWith(vault, "test mnemonic", "test-only-password", false, algorithm);
    expect(generateMnemonic).not.toHaveBeenCalled();
  });
});
