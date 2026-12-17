import { type Signer, type SignerJsonRpcConfirmation } from "@ckb-ccc/core";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, LayoutChangeEvent, Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ActivityIndicator, Button as PaperButton, Card as PaperCard, Dialog, Divider, Icon, Portal, Text, TextInput as PaperTextInput, useTheme } from "react-native-paper";
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";

import { InfoCard } from "../components/InfoCard";
import { KhieIcon } from "../components/KhieIcon";
import { useI18n, type Translate, type TranslationKey } from "../i18n";
import { type ApprovalItem } from "../khie/approvalQueue";
import { type KhieProviderSessionState } from "../khie/KhieProviderSession";
import { TransactionApprovalDetails } from "../khie/TransactionApprovalDetails";
import type { Network } from "../wallet/types";
import { FloatingLabelTextInput, formatKhieError, QuietQrCode } from "./components";
import { useDeveloperMode } from "./developerMode";
import { styles } from "./styles";

const APPROVAL_ACTION_DELAY_MS = 1_000;

export function PairingUnavailableScreen({ onWalletSettings }: { onWalletSettings: () => void }) {
  const { t } = useI18n();
  return <ScrollView contentContainerStyle={styles.page}>
    <Text accessibilityRole="header" variant="headlineMedium">Khie</Text>
    <PaperCard mode="outlined">
      <PaperCard.Content style={styles.cardContent}>
        <Text accessibilityRole="header" variant="titleMedium">{t("sphincsPairingUnavailable")}</Text>
        <Text variant="bodyMedium">{t("sphincsPairingUnsupported")}</Text>
      </PaperCard.Content>
      <PaperCard.Actions style={styles.walletNoticeActions}>
        <PaperButton mode="contained-tonal" onPress={onWalletSettings}>{t("sphincsWalletSettings")}</PaperButton>
      </PaperCard.Actions>
    </PaperCard>
  </ScrollView>;
}

export function KhieScreen({ state, pairing, approval, queuedApprovalCount, network, signer, onScan, onPair, onCancelPairing, onConnectRelay, onUnpair, onRespond }: { state: KhieProviderSessionState; pairing: boolean; approval?: ApprovalItem; queuedApprovalCount: number; network: Network; signer?: Signer; onScan: () => void; onPair: (endpoint: string) => Promise<boolean>; onCancelPairing: () => void; onConnectRelay: (address: string) => Promise<boolean>; onUnpair: () => Promise<void>; onRespond: (approved: boolean) => void }) {
  const { t } = useI18n(); const theme = useTheme(); const { developerMode } = useDeveloperMode(); const { width } = useWindowDimensions(); const scrollRef = useRef<KeyboardAwareScrollViewRef>(null); const [endpoint, setEndpoint] = useState(""); const [endpointCopied, setEndpointCopied] = useState(false); const endpointCopyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined); const approvalScrolledId = useRef<number | undefined>(undefined); const approvalOffsetY = useRef(0); const khieContentOffsetY = useRef(0); const [relayAddress, setRelayAddress] = useState(state.relayAddress); const [advancedSettingsOpen, setAdvancedSettingsOpen] = useState(false); const qrSize = Math.max(180, Math.min(420, width - 64));
  useEffect(() => setRelayAddress(state.relayAddress), [state.relayAddress]); useEffect(() => { if (!approval) approvalScrolledId.current = undefined; }, [approval]);
  const scrollToApproval = useCallback((event: LayoutChangeEvent) => { if (!approval) return; approvalOffsetY.current = event.nativeEvent.layout.y; if (approvalScrolledId.current === approval.id) return; approvalScrolledId.current = approval.id; requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: khieContentOffsetY.current + approvalOffsetY.current, animated: true })); }, [approval]);
  const scrollToApprovalAfterSummary = useCallback(() => { if (!approval) return; requestAnimationFrame(() => requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: khieContentOffsetY.current + approvalOffsetY.current, animated: true }))); }, [approval]);
  useEffect(() => { setEndpointCopied(false); if (endpointCopyTimer.current) clearTimeout(endpointCopyTimer.current); }, [state.endpoint]); useEffect(() => () => { if (endpointCopyTimer.current) clearTimeout(endpointCopyTimer.current); }, []);
  const copyEndpoint = async () => { if (!state.endpoint) return; await Clipboard.setStringAsync(state.endpoint); setEndpointCopied(true); if (endpointCopyTimer.current) clearTimeout(endpointCopyTimer.current); endpointCopyTimer.current = setTimeout(() => setEndpointCopied(false), 1600); };
  const pair = async () => { if (await onPair(endpoint)) setEndpoint(""); };
  return <KeyboardAwareScrollView ref={scrollRef} bottomOffset={16} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <Text variant="headlineMedium">Khie</Text>
    {state.paired ? null : <InfoCard title={t("khieIntroductionTitle")} description={t("khieIntroduction")} supportingText={t("khieNameMeaning")} icon={({ color, size }) => <KhieIcon size={size} color={color} />} />}
    {pairing ? (
      <View style={styles.pairingProgress}>
        <ActivityIndicator size="large" />
        <Text variant="titleLarge">
          {t(state.pairingWaitingForPeer ? "khiePairingRetryTitle" : "pairingWithKhie")}
        </Text>
        {state.pairingWaitingForPeer ? (
          <Text variant="bodyMedium" style={styles.centerText}>
            {t("khiePairingRetryBody")}
          </Text>
        ) : null}
        <PaperButton mode="text" onPress={onCancelPairing}>{t("cancel")}</PaperButton>
      </View>
    ) : state.paired ? <View style={styles.khieContent} onLayout={(event) => { khieContentOffsetY.current = event.nativeEvent.layout.y; }}>
      <View style={styles.peerOverview}>
        <View style={styles.peerHeaderRow}>
          <Text variant="titleLarge" numberOfLines={1} style={styles.flex}>
            {state.remotePeer?.name ?? (state.remotePeer ? t("unknown") : t("loadingRemotePeerDetails"))}
          </Text>
          <PaperButton compact textColor={theme.colors.error} onPress={() => void onUnpair()}>
            {t("unpair")}
          </PaperButton>
        </View>
        {state.remotePeer ? (
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }} numberOfLines={1}>
            {state.remotePeer.active ? (
              `${state.remotePeer.direct ? t("direct") : t("relayed")} · ${t("active")}`
            ) : (
              <>
                {t("inactive")}
                {" · "}
                {state.remotePeer.lastSeenAt === undefined ? (
                  `${t("lastSeen")} ${t("notAvailable")}`
                ) : (
                  <InactiveLastSeen timestamp={state.remotePeer.lastSeenAt} />
                )}
              </>
            )}
          </Text>
        ) : null}
      </View>
      {developerMode && state.remotePeer ? (
        <View style={styles.peerMetadata}>
          <View style={styles.metadataBlock}>
            <Text variant="labelMedium">Peer ID</Text>
            <Text variant="bodySmall" selectable numberOfLines={2} style={styles.mono}>
              {state.remotePeer.id}
            </Text>
          </View>
        </View>
      ) : null}
      <Divider /><ApprovalPanel item={approval} queuedCount={queuedApprovalCount} network={network} signer={signer} onRespond={onRespond} onLayout={scrollToApproval} onSummaryReady={scrollToApprovalAfterSummary} />
    </View> : <View style={styles.khieContent}>
      <View style={styles.khieMethod}><PaperButton mode="contained" icon="qrcode-scan" style={styles.scanConnectorButton} onPress={onScan}>{t("scanConnectorCode")}</PaperButton><FloatingLabelTextInput label={t("khieEndpoint")} placeholder={t("pastePairingCode")} autoCapitalize="none" autoCorrect={false} value={endpoint} onChangeText={setEndpoint} right={<PaperTextInput.Icon icon="arrow-right" disabled={!endpoint.trim()} onPress={() => void pair()} />} /></View>
      {state.error ? <View style={[styles.khieErrorNotice, { backgroundColor: theme.colors.surfaceVariant }]}><Icon source="information-outline" color={theme.colors.onSurfaceVariant} size={24} /><View style={[styles.flex, styles.khieErrorCopy]}><Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>{state.error.kind === "incompatible-pairing-code" ? t("incompatiblePairingCode") : t("operationFailed")}</Text><Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>{formatKhieError(state.error, t)}</Text></View></View> : null}
      <View style={styles.orDivider}><Divider style={styles.flex} /><Text variant="labelMedium">{t("or")}</Text><Divider style={styles.flex} /></View>
      <View style={styles.khieMethod}><Text variant="titleSmall">{t("letConnectorScanThis")}</Text>{state.endpoint ? <><QuietQrCode value={state.endpoint} size={qrSize} /><Pressable accessibilityRole="button" accessibilityLabel={endpointCopied ? t("khieEndpointCopied") : t("copyKhieEndpoint")} accessibilityLiveRegion="polite" onPress={() => void copyEndpoint()} style={({ pressed }) => [styles.endpointCopyRow, !developerMode && styles.addressCopyRowCentered, pressed && styles.endpointCopyRowPressed]}><Text variant="labelSmall" numberOfLines={1} ellipsizeMode="tail" style={[developerMode && styles.mono, styles.endpointCopyText, !developerMode && styles.endpointCopyTextCompact]}>{developerMode ? state.endpoint : t("copyKhieEndpoint")}</Text><Icon source={endpointCopied ? "check" : "content-copy"} size={18} color={theme.colors.onSurfaceVariant} /></Pressable></> : <View style={[styles.qrPlaceholder, { height: qrSize + 24 }]}><ActivityIndicator /><Text variant="bodyMedium">{state.relayConnected ? t("preparingPairingCode") : t("connectingToRelay")}</Text>{state.ready && !state.relayConnected ? <PaperButton icon="refresh" loading={state.relayConnecting} disabled={state.relayConnecting} onPress={() => void onConnectRelay(state.relayAddress)}>{t("retryRelay")}</PaperButton> : null}</View>}</View>
      {developerMode ? <PaperButton compact mode="text" icon={advancedSettingsOpen ? "chevron-up" : "chevron-down"} onPress={() => setAdvancedSettingsOpen((open) => !open)} style={styles.advancedSettingsToggle}>{t("advancedSettings")}</PaperButton> : null}{developerMode && advancedSettingsOpen ? <View style={styles.relaySettings}><FloatingLabelTextInput label={t("relayMultiaddr")} autoCapitalize="none" autoCorrect={false} value={relayAddress} onChangeText={setRelayAddress} returnKeyType="go" onSubmitEditing={() => void onConnectRelay(relayAddress)} /><PaperButton mode="contained-tonal" icon="connection" loading={state.relayConnecting} disabled={state.relayConnecting || !state.ready || !relayAddress.trim()} onPress={() => void onConnectRelay(relayAddress)}>{state.relayConnecting ? t("connecting") : state.relayConnected ? t("reconnect") : t("connectRelay")}</PaperButton></View> : null}
    </View>}
  </KeyboardAwareScrollView>;
}

export function ScannerScreen({ onCancel, onScanned, titleKey = "scanConnectorCode" }: { onCancel: () => void; onScanned: (value: string) => void; titleKey?: TranslationKey }) {
  const { t } = useI18n(); const [permission, requestPermission] = useCameraPermissions(); const scanned = useRef(false);
  useEffect(() => { const subscription = BackHandler.addEventListener("hardwareBackPress", () => { onCancel(); return true; }); return () => subscription.remove(); }, [onCancel]);
  if (!permission) return <View style={[styles.page, styles.center]}><ActivityIndicator /></View>;
  if (!permission.granted) return <View style={styles.page}><Portal><Dialog visible onDismiss={onCancel}><Dialog.Icon icon="camera" /><Dialog.Title style={styles.centerText}>{t("cameraPermissionRequired")}</Dialog.Title><Dialog.Content><Text variant="bodyMedium">{t("cameraPermissionReason")}</Text></Dialog.Content><Dialog.Actions style={styles.dialogActions}><PaperButton contentStyle={styles.extraHorizontalButtonPadding} onPress={onCancel}>{t("back")}</PaperButton><PaperButton mode="contained" contentStyle={styles.extraHorizontalButtonPadding} onPress={() => { if (permission.canAskAgain) void requestPermission(); else void Linking.openSettings(); }}>{permission.canAskAgain ? t("allowCamera") : t("openSettings")}</PaperButton></Dialog.Actions></Dialog></Portal></View>;
  return <View style={styles.scanner}><CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => { if (!scanned.current) { scanned.current = true; onScanned(data); } }} /><View style={styles.scanFooter}><Text variant="titleMedium" style={styles.scanText}>{t(titleKey)}</Text><PaperButton mode="contained-tonal" icon="close" onPress={onCancel}>{t("cancelScan")}</PaperButton></View></View>;
}

function ApprovalPanel({ item, queuedCount, network, signer, onRespond, onLayout, onSummaryReady }: { item?: ApprovalItem; queuedCount: number; network: Network; signer?: Signer; onRespond: (approved: boolean) => void; onLayout?: (event: LayoutChangeEvent) => void; onSummaryReady: () => void }) {
  const { t } = useI18n(); const theme = useTheme();
  const [actionsEnabled, setActionsEnabled] = useState(false);
  const [summaryReadyForApprovalId, setSummaryReadyForApprovalId] = useState<number>();
  const waitsForSummary = item !== undefined && signer !== undefined && item.request.method !== "connect" && item.request.method !== "sign_message";
  const summaryReady = summaryReadyForApprovalId === item?.id;
  useEffect(() => {
    if (!item) {
      setActionsEnabled(false);
      return;
    }
    setActionsEnabled(false);
    if (waitsForSummary && !summaryReady) return;
    const timeout = setTimeout(() => setActionsEnabled(true), APPROVAL_ACTION_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [item?.id, summaryReady, waitsForSummary]);
  const handleSummaryReady = useCallback(() => {
    onSummaryReady();
    if (item) setSummaryReadyForApprovalId(item.id);
  }, [item, onSummaryReady]);
  if (!item) return <Text variant="bodySmall" style={styles.requestIdle}>{t("readyForRequests")}</Text>;
  return <View onLayout={onLayout} style={styles.approvalPanel}><View style={styles.approvalHeading}><Icon source={approvalIcon(item.request)} size={24} color={theme.colors.primary} /><View style={[styles.flex, styles.metadataBlock]}><Text variant="titleLarge">{approvalTitle(item.request, t)}</Text>{queuedCount > 0 ? <Text variant="labelMedium">{t("queuedRequests", { count: queuedCount })}</Text> : null}</View></View><View style={styles.metadataBlock}><Text variant="labelMedium">{t("network")}</Text><Text variant="bodyLarge">{approvalNetwork(item.request, network, t)}</Text></View><ApprovalDetails request={item.request} signer={signer} onSummaryReady={handleSummaryReady} /><View style={styles.approvalActions}><PaperButton mode="outlined" contentStyle={styles.extraHorizontalButtonPadding} disabled={!actionsEnabled} textColor={theme.colors.error} style={styles.flexAction} onPress={() => onRespond(false)}>{t("deny")}</PaperButton><PaperButton mode="contained" contentStyle={styles.extraHorizontalButtonPadding} disabled={!actionsEnabled} style={styles.flexAction} onPress={() => onRespond(true)}>{t("allow")}</PaperButton></View></View>;
}

function ApprovalDetails({ request, signer, onSummaryReady }: { request: SignerJsonRpcConfirmation; signer?: Signer; onSummaryReady: () => void }) { const { t } = useI18n(); if (request.method === "connect") return <Text variant="bodyMedium">{t("connectApprovalDescription")}</Text>; if (request.method === "sign_message") return <PaperCard mode="contained"><PaperCard.Title title={t("message")} /><PaperCard.Content><Text variant="bodyMedium" selectable style={styles.mono}>{request.message.value}</Text></PaperCard.Content></PaperCard>; return signer ? <TransactionApprovalDetails client={signer.client} transaction={request.transaction} signer={signer} onSummaryReady={onSummaryReady} /> : <Text variant="bodyMedium">{t("unableToParse")}</Text>; }
function approvalIcon(request: SignerJsonRpcConfirmation) { return request.method === "connect" ? "link-variant" : request.method === "sign_message" ? "message-text-lock" : "file-sign"; }
export function approvalTitle(request: SignerJsonRpcConfirmation, t: Translate) { return request.method === "connect" ? t("webRequestsConnection") : request.method === "sign_message" ? t("confirmMessageSignature") : t("confirmTransactionSignature"); }
export function approvalNetwork(request: SignerJsonRpcConfirmation, fallback: Network, t: Translate) { if (request.method === "connect") return request.networkId === "ckb-mainnet" ? t("ckbMainnet") : request.networkId === "ckb-testnet" ? t("ckbTestnet") : request.networkId; return fallback === "mainnet" ? t("ckbMainnet") : t("ckbTestnet"); }
function InactiveLastSeen({ timestamp }: { timestamp: number }) { const { t } = useI18n(); const [now, setNow] = useState(Date.now); useEffect(() => { const timeout = setTimeout(() => setNow(Date.now()), nextElapsedDurationBoundary(timestamp, now)); return () => clearTimeout(timeout); }, [now, timestamp]); return `${t("lastSeen")} ${formatElapsedDuration(timestamp, now, t)}`; }
function formatElapsedDuration(timestamp: number, now: number, t: Translate) { const seconds = Math.max(0, Math.floor((now - timestamp) / 1_000)); if (seconds < 60) return seconds === 0 ? t("justNow") : t(seconds === 1 ? "secondAgo" : "secondsAgo", { count: seconds }); const minutes = Math.floor(seconds / 60); if (minutes < 60) return t(minutes === 1 ? "minuteAgo" : "minutesAgo", { count: minutes }); const hours = Math.floor(minutes / 60); if (hours < 24) return t(hours === 1 ? "hourAgo" : "hoursAgo", { count: hours }); const days = Math.floor(hours / 24); return t(days === 1 ? "dayAgo" : "daysAgo", { count: days }); }
function nextElapsedDurationBoundary(timestamp: number, now: number) { const elapsed = Math.max(0, now - timestamp); const minute = 60_000; const hour = 60 * minute; const day = 24 * hour; const unit = elapsed < minute ? 1_000 : elapsed < hour ? minute : elapsed < day ? hour : day; const nextBoundary = timestamp + (Math.floor(elapsed / unit) + 1) * unit; return Math.max(1, nextBoundary - now); }
