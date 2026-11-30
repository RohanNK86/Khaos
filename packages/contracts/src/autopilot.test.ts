import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { CascadeRunSchema, CascadeSchema, NeedSchema, PortalHealthSchema, ReceiptSchema, ToolSchema, previewDigest } from "./index.js";

const TOOLS = new URL("../../../fixtures/tools/", import.meta.url);
const fixtureTools = () => readdirSync(TOOLS).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, TOOLS), "utf8")) as Record<string, unknown>);

describe("contracts v1.5 (§19 Autopilot)", () => {
  test("every fixture tool still parses", () => {
    const tools = fixtureTools();
    expect(tools.length).toBeGreaterThan(0);
    for (const t of tools) expect(ToolSchema.safeParse(t).success).toBe(true);
  });

  test("an old tool without the new fields still parses", () => {
    const { eligibility: _e, benefit: _b, window: _w, ...old } = fixtureTools()[0]!;
    expect(ToolSchema.safeParse(old).success).toBe(true);
  });

  test("a tool with eligibility, benefit and window parses; demoData defaults to true", () => {
    const t = ToolSchema.parse({
      ...fixtureTools()[0],
      eligibility: [
        { op: "lte", concept: "annual_income", value: 250000, label: "Family income up to ₹2,50,000" },
        { op: "in", concept: "category", values: ["SC", "ST"], label: "SC or ST" },
        { op: "age_between", min: 16, max: 25, label: "Ages 16 to 25" },
      ],
      benefit: { amountInr: 12000, per: "year", label: "₹12,000 a year" },
      window: { opens: "2026-11-15", closes: "2026-12-31" },
    });
    expect(t.benefit?.demoData).toBe(true);
    expect(t.eligibility).toHaveLength(3);
    expect(ToolSchema.safeParse({ ...t, eligibility: [{ op: "lt", concept: "x", value: 1, label: "x" }] }).success).toBe(false);
  });

  test("seal fields on needs and receipts are optional", () => {
    expect(NeedSchema.parse({ kind: "confirmation", stepId: "s", preview: [], digest: "ab", seal: "human" })).toMatchObject({ seal: "human" });
    expect(NeedSchema.safeParse({ kind: "confirmation", stepId: "s", preview: [], seal: "robot" }).success).toBe(false);
    const r = { id: "r", runId: "x", toolId: "t", toolVersion: 1, siteOrigin: "o", summary: [], outputs: {}, traceHash: "h", issuedAt: "now", signature: "s", keyId: "k" };
    expect(ReceiptSchema.safeParse(r).success).toBe(true);
    expect(ReceiptSchema.parse({ ...r, prevHash: "genesis", sealCredentialId: "c" }).prevHash).toBe("genesis");
  });

  test("cascade, cascade run and portal health schemas", () => {
    expect(CascadeSchema.safeParse({ id: "c", title: "C", triggers: ["x"], steps: [] }).success).toBe(false);
    expect(CascadeSchema.safeParse({ id: "c", title: "C", triggers: ["x"], steps: [{ toolName: "a__b", why: "y" }] }).success).toBe(true);
    expect(CascadeRunSchema.safeParse({ id: "r", cascadeId: "c", status: "awaiting_seal", current: 0, runIds: [], startedAt: "t" }).success).toBe(true);
    expect(PortalHealthSchema.safeParse({ toolId: "t", toolName: "n", siteName: "s", status: "amber", note: "fixed" }).success).toBe(true);
  });

  test("previewDigest is stable and changes when one preview value changes", async () => {
    const base = { runId: "r1", stepId: "submit", toolId: "t1", toolVersion: 2, preview: [{ label: "Income", value: "180000" }, { label: "Name", value: "Ravi Demo" }] };
    const a = await previewDigest(base);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await previewDigest({ ...base, preview: base.preview.map((p) => ({ ...p })) })).toBe(a);
    expect(await previewDigest({ ...base, preview: [{ label: "Income", value: "190000" }, base.preview[1]!] })).not.toBe(a);
    expect(await previewDigest({ ...base, runId: "r2" })).not.toBe(a);
  });
});
