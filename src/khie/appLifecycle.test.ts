import { describe, expect, it, vi } from "vitest";

import { ApprovalQueue } from "./approvalQueue";
import { getKhieBackgroundState, resumeKhieSessionWhenActive } from "./appLifecycle";

describe("Khie app lifecycle", () => {
  it.each(["khie", "scanner", "home"])(
    "does not start pairing or retain a connected service on %s for unsupported wallets",
    (screen) => {
      expect(getKhieBackgroundState(false, false, screen)).toBe("idle");
      expect(getKhieBackgroundState(false, true, screen)).toBe("idle");
    },
  );

  it("waits on the pairing routes and keeps a supported paired wallet connected", () => {
    expect(getKhieBackgroundState(true, false, "khie")).toBe("waiting");
    expect(getKhieBackgroundState(true, false, "scanner")).toBe("waiting");
    expect(getKhieBackgroundState(true, false, "home")).toBe("idle");
    expect(getKhieBackgroundState(true, true, "home")).toBe("connected");
  });

  it.each(["background", "inactive"] as const)(
    "preserves the session and pending approval while %s",
    (state) => {
      const resume = vi.fn(async () => {});
      const queue = new ApprovalQueue();
      const pending = queue.enqueue({ method: "connect", networkId: "ckb-testnet" });

      expect(resumeKhieSessionWhenActive(state, { resume })).toBeUndefined();
      expect(resume).not.toHaveBeenCalled();
      expect(queue.current?.request).toEqual({
        method: "connect",
        networkId: "ckb-testnet",
      });

      queue.respond(queue.current!.id, false);
      return expect(pending).resolves.toBe(false);
    },
  );

  it("resumes the existing session when the app becomes active", async () => {
    const resume = vi.fn(async () => {});

    await resumeKhieSessionWhenActive("active", { resume });

    expect(resume).toHaveBeenCalledOnce();
  });
});
