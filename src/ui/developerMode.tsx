import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { pairingDiagnostics } from "../runtime/pairingDiagnostics";

const SIMPLE_MODE_KEY = "khie.simple-mode.v1";

type DeveloperModeContextValue = { developerMode: boolean; setDeveloperMode: (enabled: boolean) => void; pairingDiagnosticsEnabled: boolean; setPairingDiagnosticsEnabled: (enabled: boolean) => void };

const DeveloperModeContext = createContext<DeveloperModeContextValue | undefined>(undefined);

export function DeveloperModeProvider({ children }: { children: ReactNode }) {
  const [simpleMode, setSimpleModeState] = useState(true);
  const [pairingDiagnosticsEnabled, setPairingDiagnosticsState] = useState(false);
  const setPairingDiagnosticsEnabled = useCallback((enabled: boolean) => {
    pairingDiagnostics.setEnabled(enabled);
    setPairingDiagnosticsState(enabled);
  }, []);
  useEffect(() => {
    void SecureStore.getItemAsync(SIMPLE_MODE_KEY).then((saved) => { if (saved === "off") setSimpleModeState(false); }).catch(() => undefined);
    return () => pairingDiagnostics.setEnabled(false);
  }, []);
  const setDeveloperMode = useCallback((enabled: boolean) => {
    if (!enabled) setPairingDiagnosticsEnabled(false);
    setSimpleModeState(!enabled);
    void SecureStore.setItemAsync(SIMPLE_MODE_KEY, enabled ? "off" : "on").catch(() => undefined);
  }, [setPairingDiagnosticsEnabled]);
  const developerMode = !simpleMode;
  const value = useMemo(() => ({ developerMode, setDeveloperMode, pairingDiagnosticsEnabled, setPairingDiagnosticsEnabled }), [developerMode, setDeveloperMode, pairingDiagnosticsEnabled, setPairingDiagnosticsEnabled]);
  return <DeveloperModeContext.Provider value={value}>{children}</DeveloperModeContext.Provider>;
}

export function useDeveloperMode(): DeveloperModeContextValue {
  const value = useContext(DeveloperModeContext);
  if (!value) throw new Error("useDeveloperMode must be used inside DeveloperModeProvider");
  return value;
}
