// This report is deliberately separate from khieTrace: no payloads, addresses,
// peer IDs, wall-clock timestamps, or error messages can enter the export.
export const pairingDiagnosticEvents = [
  "link.decoded", "link.decode.failure", "app.pair.begin", "app.pair.success", "app.pair.failure",
  "session.start.begin", "session.start.ready", "session.start.failure",
  "relay.begin", "relay.ready", "relay.lost", "relay.failure",
  "pair.relay.ready", "pair.relay.pending", "pair.begin", "pair.decoded",
  "dial.begin", "dial.success", "dial.timeout", "dial.failure",
  "handshake.begin", "pair.peer.confirmed", "pair.success", "pair.failure", "pair.cancelled",
] as const;

const allowedEvents = new Set<string>(pairingDiagnosticEvents);
const maxEvents = 120;

export function createPairingDiagnostics(now = () => performance.now()) {
  let capture: { started: number; events: Array<{ event: (typeof pairingDiagnosticEvents)[number]; elapsedMs: number }> } | undefined;
  return {
    setEnabled(enabled: boolean) {
      capture = enabled ? { started: now(), events: [] } : undefined;
    },
    record(event: (typeof pairingDiagnosticEvents)[number]) {
      if (!capture || !allowedEvents.has(event)) return;
      if (capture.events.length === maxEvents) capture.events.shift();
      capture.events.push({ event, elapsedMs: Math.round(now() - capture.started) });
    },
    report() {
      if (!capture?.events.length) return undefined;
      return JSON.stringify({ version: 1, events: capture.events }, null, 2);
    },
  };
}

export const pairingDiagnostics = createPairingDiagnostics();
