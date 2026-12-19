import { describe, expect, it } from "vitest";
import { createPairingDiagnostics } from "./pairingDiagnostics";

describe("pairing diagnostics", () => {
  it("only records while explicitly enabled and clears on disable", () => {
    let now = 100;
    const capture = createPairingDiagnostics(() => now);
    capture.record("pair.begin");
    expect(capture.report()).toBeUndefined();
    capture.setEnabled(true);
    now = 115;
    capture.record("dial.begin");
    now = 10_115;
    capture.record("dial.timeout");
    expect(JSON.parse(capture.report()!)).toEqual({
      version: 1,
      events: [
        { event: "dial.begin", elapsedMs: 15 },
        { event: "dial.timeout", elapsedMs: 10_015 },
      ],
    });
    capture.setEnabled(false);
    capture.record("pair.success");
    expect(capture.report()).toBeUndefined();
    capture.setEnabled(true);
    expect(capture.report()).toBeUndefined();
  });

  it("drops unknown events and bounds memory", () => {
    let now = 0;
    const capture = createPairingDiagnostics(() => now);
    capture.setEnabled(true);
    Reflect.apply(capture.record, undefined, ["not an allowed event"]);
    expect(capture.report()).toBeUndefined();
    for (now = 0; now <= 120; now++) capture.record("dial.begin");
    const { events } = JSON.parse(capture.report()!);
    expect(events).toHaveLength(120);
    expect(events[0].elapsedMs).toBe(1);
    expect(events.at(-1).elapsedMs).toBe(120);
  });
});
