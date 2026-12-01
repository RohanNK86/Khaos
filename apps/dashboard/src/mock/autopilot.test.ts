import { describe, expect, it } from "vitest";
import { label, t } from "../lib/i18n";
import { attackLog } from "../lib/autopilot";
import { personas } from "../lib/fixtures";
import { MOCK_FALLBACK_CODE } from "./autopilot";
import { createMockClient } from "./client";

describe("mock autopilot client (pages render without the API)", () => {
  it("radar is the real computation over the fixture tools: Ravi ₹15,600 + the ₹25,000 listing-only laptop scheme", async () => {
    const ravi = personas().find((p) => p.id === "ravi")!;
    const r = await createMockClient().radar(ravi.details);
    expect(r.unclaimedInr).toBe(15600 + 25000);
    expect(r.items.find((i) => i.toolName === "apply_scholarship")?.verdict).toBe("eligible");
  });

  it("seal: options carry a digest challenge; the fallback code seals a waiting run", async () => {
    const c = createMockClient();
    const waiting = (await c.listRuns({ limit: 100 })).find((r) => r.status === "awaiting_confirmation");
    expect(waiting).toBeDefined();
    const options = await c.sealOptions(waiting!.id);
    expect(options.challenge.length).toBeGreaterThan(20);
    await expect(c.seal(waiting!.id, { code: "000000" })).rejects.toMatchObject({ status: 403 });
    expect((await c.seal(waiting!.id, { code: MOCK_FALLBACK_CODE })).status).toBe("succeeded");
    await c.sealRegisterVerify({});
    expect((await c.sealStatus()).registered).toBe(1);
  });

  it("seal password: set it, then the right password over the shown digest seals a waiting run", async () => {
    const c = createMockClient();
    const waiting = (await c.listRuns({ limit: 100 })).find((r) => r.status === "awaiting_confirmation")!;
    expect((await c.sealStatus()).passwordSet).toBe(false);
    await expect(c.sealSetPassword({ password: "short" })).rejects.toMatchObject({ status: 400 });
    await c.sealSetPassword({ password: "correct horse" });
    expect((await c.sealStatus()).passwordSet).toBe(true);
    await expect(c.sealSetPassword({ password: "other password" })).rejects.toMatchObject({ status: 403 });
    const need = (await c.getRun(waiting.id)).need;
    const digest = need?.kind === "confirmation" ? need.digest! : "";
    await expect(c.sealWithPassword(waiting.id, { password: "wrong horse", digest })).rejects.toMatchObject({ status: 403 });
    await expect(c.sealWithPassword(waiting.id, { password: "correct horse", digest: "00".repeat(32) })).rejects.toMatchObject({ status: 403 });
    expect((await c.sealWithPassword(waiting.id, { password: "correct horse", digest })).status).toBe("succeeded");
  });

  it("cascade, watchdog and chain", async () => {
    const c = createMockClient();
    const m = await c.matchCascade("I just passed my 12th");
    expect(m.cascade?.id).toBe("class12_passed");
    const run = await c.startCascade("class12_passed", {}, true);
    expect((await c.getCascadeRun(run.id)).status).toBe("running");
    expect((await c.watchdog()).every((h) => h.status === "unknown")).toBe(true);
    expect((await c.watchdogCheck()).some((h) => h.status === "amber")).toBe(true);
    expect((await c.verifyChain()).valid).toBe(true);
  });
});

describe("seal page dictionary", () => {
  it("translates preview labels and page text; unknown labels stay English", () => {
    expect(label("Annual family income (Rs)", "kn")).toBe("ಕುಟುಂಬದ ವಾರ್ಷಿಕ ಆದಾಯ (ರೂ)");
    expect(label("Applicant name", "hi")).toBe("आवेदक का नाम");
    expect(label("Applicant name", "en")).toBe("Applicant name");
    expect(label("Something new", "kn")).toBe("Something new");
    expect(t("approve", "hi")).toBe("फ़िंगरप्रिंट या चेहरे से मंज़ूरी दें");
  });
});

describe("attack log", () => {
  it("collects warnings from run traces", () => {
    const log = attackLog([{ id: "r", trace: [{ stepId: "s", status: "passed", preResults: [], postResults: [], startedAt: "t", durationMs: 1, warnings: ["w1"] }] } as never]);
    expect(log).toEqual([{ runId: "r", stepId: "s", text: "w1", at: "t" }]);
  });
});
