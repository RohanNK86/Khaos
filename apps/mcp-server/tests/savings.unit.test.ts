import { expect, test } from "vitest";
import type { Run } from "@mcpify/contracts";
import { ASSUMPTIONS, SavingsLedger, estimateSavings, screenshotAgentTokens, stepsDone } from "../src/savings.js";

const run = (id: string, statuses: string[]): Run => ({
  id, toolId: "t", toolVersion: 1, mode: "owner", dryRun: false, status: "running", inputsRedacted: {}, outputs: {}, startedAt: "2026-12-02T00:00:00Z",
  trace: statuses.map((status, i) => ({ stepId: `s${i}`, status, preResults: [], postResults: [], startedAt: "2026-12-02T00:00:00Z", durationMs: 1 })) as Run["trace"],
});

test("screenshot agent: one turn per step + 2, screenshots capped, history grows", () => {
  const shot = ASSUMPTIONS.screenshotTokens;
  // 1 step → 3 turns: 1, 2, 3 screenshots; history 0, 200, 400
  expect(screenshotAgentTokens(1)).toEqual({ input: 3 * 2000 + 6 * shot + 600, output: 3 * 150 });
  expect(screenshotAgentTokens(20).input).toBeGreaterThan(screenshotAgentTokens(10).input * 1.9);
});

test("a 20-step form over 5 MCP calls saves most of the tokens and cost (same model on both sides)", () => {
  const s = estimateSavings(20, 5);
  expect(s.mcpify).toMatchObject({ input: 2500, output: 500 });
  expect(s.tokensSaved).toBe(s.screenshotAgent.input + s.screenshotAgent.output - 3000);
  expect(s.usdSaved).toBeCloseTo(s.screenshotAgent.usd - s.mcpify.usd, 10);
  expect(s.tokensSaved / (s.screenshotAgent.input + s.screenshotAgent.output)).toBeGreaterThan(0.95);
  expect(estimateSavings(0, 0).mcpCalls).toBe(1);
});

test("ledger: only runs started through MCP count, each MCP call counted, live progress via refresh", () => {
  const l = new SavingsLedger();
  l.call(run("watchdog", ["passed"]));
  expect(l.totals().runs).toBe(0);
  l.call(run("a", ["passed"]), true);
  l.call(run("a", ["passed", "passed", "awaiting"]));
  expect(l.callsOf("a")).toBe(2);
  expect(stepsDone(run("x", ["passed", "blocked_dry_run", "failed", "skipped", "awaiting"]))).toBe(3);
  const before = l.totals().tokensSaved;
  l.refresh(run("a", ["passed", "passed", "passed", "passed"]));
  l.refresh(run("watchdog", ["passed", "passed"]));
  const t = l.totals();
  expect(t).toMatchObject({ runs: 1, mcpCalls: 2 });
  expect(t.tokensSaved).toBe(estimateSavings(4, 2).tokensSaved);
  expect(t.tokensSaved).toBeGreaterThan(before);
});
