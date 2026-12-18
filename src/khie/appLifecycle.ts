import type { AppStateStatus } from "react-native";

export type ResumableKhieSession = {
  resume: () => Promise<void>;
};

export function resumeKhieSessionWhenActive(
  state: AppStateStatus,
  session?: ResumableKhieSession,
): Promise<void> | undefined {
  if (state === "active") {
    return session?.resume();
  }
}

export function getKhieBackgroundState(
  pairingSupported: boolean,
  paired: boolean,
  screen: string,
): "idle" | "waiting" | "connected" {
  if (!pairingSupported) return "idle";
  if (paired) return "connected";
  return screen === "khie" || screen === "scanner" ? "waiting" : "idle";
}
