import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ToolSchema, type RepairProposal, type Run, type StepContract, type Tool } from "@mcpify/contracts";
import { canaryInputs, explainRepair, healthFromRun, sampleFromPattern } from "../src/watchdog.js";

const tool = (f: string) => ToolSchema.parse(JSON.parse(readFileSync(new URL(`../../../fixtures/tools/${f}`, import.meta.url), "utf8"))) as Tool;
const scholarship = tool("scholarship.apply_scholarship.v1.json");
const buspass = tool("buspass.renew_bus_pass.v1.json");
const income = scholarship.steps.find((s) => s.id === "enter_annual_income")!;
const course = scholarship.steps.find((s) => s.id === "select_course")!;

describe("canaryInputs", () => {
  test("obviously fake, deterministic values that satisfy the schema", () => {
    const a = canaryInputs(scholarship);
    expect(a).toEqual(canaryInputs(scholarship));
    expect(a).toMatchObject({
      applicant_name: "Canary Test", date_of_birth: "2000-01-01", gender: "Male", mobile: "6000000000", email: "canary@example.invalid",
      course: "B.Sc", year_of_study: "1st Year", annual_income: 0, category: "General", declaration: true, income_certificate: "sample-income-certificate.pdf",
    });
  });
  test("dates keep 'to' after 'from'; patterns give the simplest match; overrides win", () => {
    const b = canaryInputs(buspass);
    expect(b).toMatchObject({ pass_number: "BPS-0000-000000", from_date: "2026-12-01", to_date: "2027-01-01", route: "Route 7: Old Bus Stand - Demo University", photo: "sample-student-photo.png" });
    expect(canaryInputs(buspass, { pass_number: "BPS-2025-004217" }).pass_number).toBe("BPS-2025-004217");
    expect(sampleFromPattern(String.raw`^[A-Z]{4}\d{7}$`)).toBe("AAAA0000000");
    expect(sampleFromPattern(String.raw`^SSP-\d{4}-\d{6}$`)).toBe("SSP-0000-000000");
    expect(sampleFromPattern("^(a|b)$")).toBeUndefined();
  });
});

/** Proposals shaped like the Layout Lab results in RESULTS.md. */
function proposal(over: Partial<RepairProposal> & { proposedStep: StepContract }): RepairProposal {
  return {
    id: "p1", toolId: scholarship.id, fromVersion: 1, stepId: over.proposedStep.id, reason: "x",
    evidence: { domSnapshotBlobId: "blob", failedChecks: ["no locator matched exactly one visible element (tried testid, id, name, label)"] },
    method: "heuristic", confidence: 0.93, sandbox: { passed: true, detail: "dry run passed" }, reversible: true, status: "auto_applied",
    createdAt: "2026-12-01T00:00:00Z", ...over,
  };
}
const m1m2 = proposal({ proposedStep: { ...income, locators: [{ kind: "label", value: "Family Income (per annum)" }, { kind: "id", value: "ctl00_ContentPlaceHolder1_txtFamIncome" }, { kind: "id", value: "ctl00_ContentPlaceHolder1_txtIncome" }] } });
const m6 = proposal({ proposedStep: income, method: "heuristic", confidence: 0.18, sandbox: { passed: false, detail: "sandbox not run" }, status: "needs_rerecord" });
const m9 = proposal({ proposedStep: { ...course, action: { type: "select", param: "course", optionAliases: { "B.Sc": "Bachelor of Science", "B.Com": "Bachelor of Commerce" } } }, confidence: 0.9 });

describe("explainRepair", () => {
  test("M1+M2: renamed income box found again by its label", () => {
    expect(explainRepair(m1m2)).toBe("The annual income box was renamed (id txtIncome → txtFamIncome); MCPify found it again by its label.");
  });
  test("M9: renamed options are mapped", () => {
    expect(explainRepair(m9)).toBe("The course list has renamed options (B.Sc → Bachelor of Science and 1 more); MCPify maps the old values to the new ones.");
  });
  test("M6: needs a person to record again", () => {
    expect(explainRepair(m6)).toMatch(/^The annual income box no longer fits the page .* a person needs to record this form again\.$/);
  });
});

describe("healthFromRun", () => {
  const run = (over: Partial<Run>): Run => ({
    id: "r", toolId: scholarship.id, toolVersion: 1, mode: "owner", dryRun: true, status: "dry_run_complete",
    inputsRedacted: {}, outputs: {}, startedAt: "2026-12-01T10:00:00.000Z", endedAt: "2026-12-01T10:00:08.900Z",
    trace: [{ stepId: "a", status: "passed", preResults: [], postResults: [], startedAt: "", durationMs: 1 }, { stepId: "send_otp", status: "blocked_dry_run", preResults: [], postResults: [], startedAt: "", durationMs: 1 }],
    ...over,
  });
  test("clean → green", () => {
    expect(healthFromRun(run({}))).toEqual({ status: "green", note: "All 1 steps passed in 8.9 s; nothing was sent." });
  });
  test("M1+M2 auto-applied → amber with the plain note", () => {
    const h = healthFromRun(run({ toolVersion: 2 }), m1m2);
    expect(h.status).toBe("amber");
    expect(h.note).toBe("The annual income box was renamed (id txtIncome → txtFamIncome); MCPify found it again by its label. Repaired automatically; the check passed in 8.9 s.");
  });
  test("M6 → red, needs a human", () => {
    const h = healthFromRun(run({ status: "failed", failedStepId: "enter_annual_income" }), m6, scholarship);
    expect(h.status).toBe("red");
    expect(h.note).toMatch(/Needs a human\.$/);
  });
  test("failed without a proposal, pending repairs → red; a human-only step → green up to there", () => {
    expect(healthFromRun(run({ status: "failed", failedStepId: "enter_annual_income", trace: [{ stepId: "enter_annual_income", status: "failed", preResults: [], postResults: [], startedAt: "", durationMs: 1, error: "no locator matched" }] }), undefined, scholarship))
      .toEqual({ status: "red", note: "Stopped safely at \"Fill the applicant's annual family income\": no locator matched. Needs a human; nothing was sent." });
    expect(healthFromRun(run({ status: "repair_pending", failedStepId: "x" })).status).toBe("red");
    expect(healthFromRun(run({ status: "awaiting_user_input", need: { kind: "user_input", stepId: "enter_password", param: "password", prompt: "p", sensitive: true } }))).toEqual({ status: "green", note: '1 steps passed up to "enter_password", which only a person can do; nothing was sent.' });
  });
});
