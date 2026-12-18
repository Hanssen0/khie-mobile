import { useEffect, useState } from "react";
import { BackHandler, Linking, ScrollView, useWindowDimensions, View } from "react-native";
import { ActivityIndicator, Card as PaperCard, Chip, HelperText, Icon, List, Button as PaperButton, SegmentedButtons, Switch, Text, TouchableRipple, useTheme } from "react-native-paper";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { KhieIcon } from "../components/KhieIcon";
import { useI18n } from "../i18n";
import { type SecureStoreWalletVault, type WalletCredential } from "../storage/walletVault";
import { type TrustDevice } from "../trust/native";
import { assertValidMnemonic } from "../wallet/derivation";
import { createMnemonicChallenges, type MnemonicChallenge } from "../wallet/mnemonicChallenge";
import { MIN_WALLET_PASSWORD_LENGTH } from "../wallet/password";
import { generateMnemonic, persistFirstMnemonicWallet, persistWallet } from "../wallet/walletService";
import { SPHINCS_ALGORITHM, type MnemonicAlgorithm, type WalletState } from "../wallet/types";
import { BackButton, LinkButton, PrimaryButton, SecondaryButton, WalletTextInput } from "./components";
import { LanguageMenu } from "./navigation";
import { styles } from "./styles";
import type { Onboarding } from "./types";
import { TrustWalletBanner, TrustWalletPicker } from "./TrustDeviceScreen";

type MnemonicDraft = { mnemonic: string; algorithm: MnemonicAlgorithm };

export function OnboardingScreen({ mode, vault, hasMasterPassword, onUnlockMasterPassword, onMode, onComplete, onConnectTrust, onCancel, onError }: {
  mode: Onboarding;
  vault: SecureStoreWalletVault;
  hasMasterPassword: boolean;
  onUnlockMasterPassword: () => Promise<WalletCredential>;
  onMode: (mode: Onboarding) => void;
  onComplete: (state: WalletState) => Promise<void> | void;
  onConnectTrust: (device: TrustDevice) => Promise<void>;
  onCancel?: () => void;
  onError: (cause: unknown) => void;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const [restoreAlgorithm, setRestoreAlgorithm] = useState<MnemonicAlgorithm>("secp256k1");
  const [fromSphincsShortcut] = useState(mode === "sphincs");
  const [generatedDraft, setGeneratedDraft] = useState<MnemonicDraft>();
  const [restoreMnemonic, setRestoreMnemonic] = useState("");
  const [challenges, setChallenges] = useState<MnemonicChallenge[]>([]);
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [challengeError, setChallengeError] = useState(false);
  const [passwordDraft, setPasswordDraft] = useState<MnemonicDraft & { source: "create" | "restore" }>();
  const [newWalletPassword, setNewWalletPassword] = useState("");
  const [confirmWalletPassword, setConfirmWalletPassword] = useState("");
  const [enableBiometricUnlock, setEnableBiometricUnlock] = useState(false);
  const [busy, setBusy] = useState(false);

  const goBack = () => {
    if (busy) return;
    if (mode === "confirm") onMode("create");
    else if (mode === "password") {
      setPasswordDraft(undefined);
      setNewWalletPassword("");
      setConfirmWalletPassword("");
      onMode(passwordDraft?.source ?? "start");
    } else if (mode === "create") {
      setGeneratedDraft(undefined);
      setChallenges([]);
      if (fromSphincsShortcut && onCancel) onCancel();
      else onMode("start");
    } else if (mode === "sphincs" && onCancel) onCancel();
    else if (mode === "start") onCancel?.();
    else {
      setRestoreMnemonic("");
      onMode("start");
    }
  };

  useEffect(() => {
    if (mode === "start" && !onCancel) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
  });

  useEffect(() => {
    if (mode !== "sphincs") return;
    try {
      setGeneratedDraft({ mnemonic: generateMnemonic(SPHINCS_ALGORITHM), algorithm: SPHINCS_ALGORITHM });
      onMode("create");
    } catch (cause) {
      onError(cause);
      if (onCancel) onCancel();
      else onMode("start");
    }
  }, [mode, onCancel, onError, onMode]);

  const beginCreate = (algorithm: MnemonicAlgorithm = "secp256k1") => {
    try {
      const draft = { mnemonic: generateMnemonic(algorithm), algorithm };
      setGeneratedDraft(draft);
      setChallenges([]);
      setChallengeIndex(0);
      setChallengeError(false);
      onMode("create");
    } catch (cause) { onError(cause); }
  };
  const beginRestore = () => {
    setRestoreAlgorithm("secp256k1");
    setRestoreMnemonic("");
    onMode("restore");
  };
  const beginPasswordSetup = async ({ mnemonic: value, algorithm }: MnemonicDraft, source: "create" | "restore") => {
    try {
      const mnemonic = assertValidMnemonic(value);
      if (hasMasterPassword) {
        setBusy(true);
        const credential = await onUnlockMasterPassword();
        await onComplete(await persistWallet(vault, mnemonic, credential, algorithm));
        return;
      }
      setPasswordDraft({ mnemonic, algorithm, source });
      setNewWalletPassword("");
      setConfirmWalletPassword("");
      setEnableBiometricUnlock(vault.canUseBiometrics());
      onMode("password");
    } catch (cause) { onError(cause); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!passwordDraft) return;
    setBusy(true);
    try { await onComplete(await persistFirstMnemonicWallet(vault, passwordDraft.mnemonic, newWalletPassword, enableBiometricUnlock, passwordDraft.algorithm)); }
    catch (cause) { onError(cause); }
    finally { setBusy(false); }
  };
  const beginConfirmation = () => {
    if (!generatedDraft) return;
    setChallenges(createMnemonicChallenges(generatedDraft.mnemonic));
    setChallengeIndex(0);
    setChallengeError(false);
    onMode("confirm");
  };
  const answerChallenge = (answer: string) => {
    const challenge = challenges[challengeIndex];
    if (!challenge || !generatedDraft || busy) return;
    if (answer === challenge.answer) {
      if (challengeIndex + 1 < challenges.length) { setChallengeIndex(challengeIndex + 1); setChallengeError(false); }
      else void beginPasswordSetup(generatedDraft, "create");
      return;
    }
    setChallengeError(true);
  };

  const walletTypeSelector = (algorithm: MnemonicAlgorithm, onSwitch: (value: MnemonicAlgorithm) => void) => {
    const onValueChange = (value: string) => {
      if (busy || value === algorithm) return;
      if (value === "secp256k1" || value === SPHINCS_ALGORITHM) onSwitch(value);
    };
    const options = [
      { value: "secp256k1", label: t("standardWalletType") },
      { value: SPHINCS_ALGORITHM, label: t("postQuantumWalletType") },
    ];
    return <View style={styles.walletTypeCopy}>
      <Text variant="labelLarge">{t("walletType")}</Text>
      {fontScale > 1 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={t("walletType")} style={[styles.walletTypeRadioGroup, { borderColor: theme.colors.outline }]}>
          {options.map(({ value, label }) => (
            <TouchableRipple key={value} accessibilityRole="radio" accessibilityLabel={label} aria-checked={algorithm === value} disabled={busy} onPress={() => onValueChange(value)}>
              <View style={styles.walletTypeRadioRow}>
                <View aria-hidden>
                  <Icon source={algorithm === value ? "radiobox-marked" : "radiobox-blank"} size={24} color={algorithm === value ? theme.colors.primary : theme.colors.onSurfaceVariant} />
                </View>
                <Text variant="labelLarge" style={styles.walletTypeRadioLabel}>{label}</Text>
              </View>
            </TouchableRipple>
          ))}
        </View>
      ) : (
        <SegmentedButtons
          density="small"
          value={algorithm}
          onValueChange={onValueChange}
          buttons={options.map((option) => ({ ...option, disabled: busy, showSelectedCheck: true }))}
        />
      )}
    </View>;
  };
  if (mode === "sphincs") return null;
  if (mode === "start") {
    return <ScrollView contentContainerStyle={styles.onboardingStart}>
      {onCancel ? <BackButton onPress={onCancel} /> : null}
      <View style={styles.onboardingContent}>
        <KhieIcon size={64} color={theme.colors.primary} />
        <Text variant="displaySmall">{onCancel ? t("addWallet") : "Khie Wallet"}</Text>
        {!onCancel ? <Text variant="bodyLarge" style={styles.centerText}>{t("tagline")}</Text> : null}
        <PrimaryButton label={t("createWallet")} onPress={() => beginCreate()} disabled={busy} />
        <SecondaryButton label={t("restoreWallet")} onPress={beginRestore} disabled={busy} />
        <LinkButton label={t("connectTrustWallet")} onPress={() => onMode("trust")} />
        {!onCancel ? <>
          <PaperCard mode="elevated" style={styles.onboardingSafetyNotice}>
            <PaperCard.Content style={styles.onboardingSafetyNoticeContent}>
              <Icon source="shield-alert-outline" size={20} color={theme.colors.primary} />
              <View style={styles.onboardingSafetyNoticeCopy}>
                <Text variant="titleSmall">{t("safetyNoticeTitle")}</Text>
                <Text variant="bodySmall">{t("safetyNotice")}</Text>
              </View>
            </PaperCard.Content>
          </PaperCard>
          <LanguageMenu />
        </> : null}
      </View>
    </ScrollView>;
  }
  if (mode === "trust") return <ScrollView contentContainerStyle={styles.page}>
    <BackButton onPress={() => onMode("start")} />
    <TrustWalletBanner />
    <Text variant="headlineMedium">{t("connectTrustWallet")}</Text>
    <View style={[styles.trustRiskNotice, { backgroundColor: theme.colors.surfaceVariant }]}>
      <View style={styles.trustRiskNoticeHeader}><Icon source="information-outline" size={24} color={theme.colors.primary} />
        <Text variant="titleMedium" style={[styles.flex, { color: theme.colors.onSurfaceVariant }]}>{t("trustRiskTitle")}</Text>
      </View>
      <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>{t("trustRiskDescription")}</Text>
      <PaperButton compact mode="text" icon="open-in-new" style={styles.trustRiskLink} textColor={theme.colors.primary} onPress={() => void Linking.openURL("https://github.com/cryptape/trust-android").catch(() => undefined)}>{t("trustOriginalRepository")}</PaperButton>
    </View>
    <Text variant="bodyMedium">{t("trustWalletScanHint")}</Text>
    <TrustWalletPicker onConnect={onConnectTrust} />
  </ScrollView>;
  if (mode === "restore") return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <BackButton onPress={goBack} />
    <Text accessibilityRole="header" variant="headlineMedium">{t("restoreWallet")}</Text>
    {walletTypeSelector(restoreAlgorithm, setRestoreAlgorithm)}
    {restoreAlgorithm === SPHINCS_ALGORITHM ? <Text variant="bodyMedium">{t("sphincsRestoreHint")}</Text> : null}
    <Text variant="bodyMedium">{t("enterMnemonic")}</Text>
    <WalletTextInput style={styles.mnemonicInput} multiline label={t("mnemonic")} autoCapitalize="none" autoCorrect={false} placeholder="word1 word2 …" value={restoreMnemonic} onChangeText={setRestoreMnemonic} />
    <PrimaryButton label={busy ? t("saving") : t("restore")} onPress={() => void beginPasswordSetup({ mnemonic: restoreMnemonic, algorithm: restoreAlgorithm }, "restore")} disabled={busy} />
  </ScrollView>;
  if (mode === "create") {
    if (!generatedDraft) return null;
    const words = generatedDraft.mnemonic.split(" ");
    return <ScrollView contentContainerStyle={styles.page}>
      <BackButton onPress={goBack} />
      <Text accessibilityRole="header" variant="headlineMedium">{t("backupMnemonic")}</Text>
      {walletTypeSelector(generatedDraft.algorithm, beginCreate)}
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{t("walletTypeChangesPhrase")}</Text>
      {generatedDraft.algorithm === SPHINCS_ALGORITHM ? <Text variant="bodyMedium">{t("sphincsRecoveryHint")}</Text> : null}
      <HelperText type="error" visible>{t("backupWarning")}</HelperText>
      <View style={styles.words}>{words.map((word, index) => <Chip key={`${word}-${index}`} compact mode="flat">{index + 1}. {word}</Chip>)}</View>
      <PrimaryButton label={t("continueToVerification")} onPress={beginConfirmation} />
    </ScrollView>;
  }
  if (mode === "password") {
    const passwordTooShort = newWalletPassword.length > 0 && [...newWalletPassword].length < MIN_WALLET_PASSWORD_LENGTH;
    const passwordsDoNotMatch = confirmWalletPassword.length > 0 && confirmWalletPassword !== newWalletPassword;
    const biometricAvailable = vault.canUseBiometrics();
    return <KeyboardAwareScrollView bottomOffset={16} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <BackButton onPress={goBack} />
      <Text variant="headlineMedium">{t("setWalletPassword")}</Text>
      <Text variant="bodyMedium">{t("walletPasswordDescription")}</Text>
      <WalletTextInput autoFocus label={t("walletPassword")} secureTextEntry value={newWalletPassword} onChangeText={setNewWalletPassword} />
      {passwordTooShort ? <HelperText type="error" visible>{t("walletPasswordTooShort")}</HelperText> : null}
      <WalletTextInput label={t("confirmWalletPassword")} secureTextEntry returnKeyType="done" value={confirmWalletPassword} onChangeText={setConfirmWalletPassword} onSubmitEditing={() => {
        if ([...newWalletPassword].length >= MIN_WALLET_PASSWORD_LENGTH && confirmWalletPassword === newWalletPassword && !busy) void save();
      }} />
      {passwordsDoNotMatch ? <HelperText type="error" visible>{t("walletPasswordsDoNotMatch")}</HelperText> : null}
      <List.Item accessibilityRole="switch" accessibilityState={{ checked: enableBiometricUnlock, disabled: !biometricAvailable }} title={t("biometricUnlock")} description={({ color, fontSize }) => <Text style={{ color, fontSize }}>{biometricAvailable ? t("biometricUnlockDescription") : t("biometricUnlockUnavailable")}</Text>} left={(props) => <List.Icon {...props} icon="fingerprint" style={[props.style, styles.listItemCenteredAccessory]} />} right={(props) => <View pointerEvents="none" style={[props.style, styles.listItemCenteredAccessory]}><Switch disabled={!biometricAvailable} value={enableBiometricUnlock} /></View>} onPress={() => { if (biometricAvailable) setEnableBiometricUnlock((value) => !value); }} />
      <PrimaryButton label={busy ? t("saving") : t("saveWallet")} disabled={busy || [...newWalletPassword].length < MIN_WALLET_PASSWORD_LENGTH || confirmWalletPassword !== newWalletPassword} onPress={() => void save()} />
    </KeyboardAwareScrollView>;
  }
  const challenge = challenges[challengeIndex];
  return <ScrollView contentContainerStyle={styles.page}>
    <BackButton onPress={goBack} />
    <Text variant="headlineMedium">{t("verifyMnemonic")}</Text>
    <Text variant="labelLarge">{t("mnemonicQuestionProgress", { current: challengeIndex + 1, total: challenges.length || 2 })}</Text>
    <Text variant="bodyLarge">{t("selectMnemonicWord", { number: challenge?.position ?? 1 })}</Text>
    {challengeError ? <HelperText type="error" visible>{t("incorrectMnemonicWord")}</HelperText> : null}
    {challenge?.options.map((option) => <PaperButton key={option} mode="contained-tonal" disabled={busy} onPress={() => answerChallenge(option)}>{option}</PaperButton>)}
    {busy ? <ActivityIndicator /> : null}
  </ScrollView>;
}
