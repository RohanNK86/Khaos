/**
 * Estimated tokens and cost an MCP call saves compared with a screenshot ("computer use") agent filling the same form.
 * An ESTIMATE from stated assumptions (shown on the live page), not a measurement: the measured baseline is still
 * open in bench/README.md. Both sides are priced on the same model, so only the way of working differs.
 */
import type { Run } from "@mcpify/contracts";

export const ASSUMPTIONS = {
  model: "Claude Sonnet 5.5",
  inputUsdPerM: 2,
  outputUsdPerM: 10,
  /** 1280×800 screenshot ≈ width × height / 750 tokens. */
  screenshotTokens: Math.round((1280 * 800) / 750),
  /** Computer-use agents usually keep only the latest few screenshots in context. */
  screenshotsKept: 3,
  /** System prompt + computer tool definition + the task, sent on every turn. */
  fixedPromptTokens: 2000,
  /** Earlier turns' text (reasoning + actions) that stays in the history, per turn. */
  historyTokensPerTurn: 200,
  outputTokensPerTurn: 150,
  /** Turns besides one per form step: open the page, read the result. */
  extraTurns: 2,
  /** The calling agent's side of one MCP call: tool arguments + compact JSON result. */
  mcpInputTokensPerCall: 500,
  mcpOutputTokensPerCall: 100,
} as const;

export interface Tokens {
  input: number;
  output: number;
}

export interface Savings {
  steps: number;
  mcpCalls: number;
  screenshotAgent: Tokens & { usd: number };
  mcpify: Tokens & { usd: number };
  tokensSaved: number;
  usdSaved: number;
}

const A = ASSUMPTIONS;
const usd = (t: Tokens) => (t.input * A.inputUsdPerM + t.output * A.outputUsdPerM) / 1e6;

/** A screenshot agent doing `steps` form actions: one screenshot + one action per turn, history resent every turn. */
export function screenshotAgentTokens(steps: number): Tokens {
  const turns = steps + A.extraTurns;
  let input = 0;
  for (let t = 1; t <= turns; t++) {
    input += A.fixedPromptTokens + Math.min(t, A.screenshotsKept) * A.screenshotTokens + (t - 1) * A.historyTokensPerTurn;
  }
  return { input, output: turns * A.outputTokensPerTurn };
}

export function mcpifyTokens(calls: number): Tokens {
  return { input: calls * A.mcpInputTokensPerCall, output: calls * A.mcpOutputTokensPerCall };
}

export function estimateSavings(steps: number, mcpCalls: number): Savings {
  const shot = screenshotAgentTokens(steps);
  const mcp = mcpifyTokens(Math.max(1, mcpCalls));
  const s = { ...shot, usd: usd(shot) };
  const m = { ...mcp, usd: usd(mcp) };
  return {
    steps,
    mcpCalls: Math.max(1, mcpCalls),
    screenshotAgent: s,
    mcpify: m,
    tokensSaved: Math.max(0, s.input + s.output - m.input - m.output),
    usdSaved: Math.max(0, s.usd - m.usd),
  };
}

/** Form actions the engine has done so far (grows live while the run is going). */
export const stepsDone = (run: Run) => run.trace.filter((t) => t.status === "passed" || t.status === "failed" || t.status === "blocked_dry_run").length;

/** Runs that agents started through MCP (not watchdog checks or dashboard runs), with how many MCP calls each took. */
export class SavingsLedger {
  readonly since = new Date().toISOString();
  private readonly runs = new Map<string, { calls: number; run: Run }>();

  /** An MCP tool call returned this run (start, continue, get or cancel). */
  call(run: Run, started = false): void {
    const known = this.runs.get(run.id);
    if (!known && !started) return;
    if (!known && this.runs.size >= 1000) this.runs.delete(this.runs.keys().next().value!);
    this.runs.set(run.id, { calls: (known?.calls ?? 0) + 1, run });
  }

  /** Newer state of a run seen elsewhere (the live page polls); counts no call. */
  refresh(run: Run): void {
    const known = this.runs.get(run.id);
    if (known) known.run = run;
  }

  callsOf(runId: string): number | undefined {
    return this.runs.get(runId)?.calls;
  }

  totals() {
    let tokensSaved = 0, usdSaved = 0, calls = 0;
    for (const { calls: c, run } of this.runs.values()) {
      const s = estimateSavings(stepsDone(run), c);
      tokensSaved += s.tokensSaved;
      usdSaved += s.usdSaved;
      calls += c;
    }
    return { since: this.since, runs: this.runs.size, mcpCalls: calls, tokensSaved, usdSaved, assumptions: ASSUMPTIONS };
  }
}
