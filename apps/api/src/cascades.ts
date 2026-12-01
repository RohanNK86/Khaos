/**
 * Life-event cascades (01-CONTRACTS §21): one sentence starts several forms in order. Each step is a normal run
 * (so every commit still waits for the person's seal); a finished step's details and outputs prefill the next one.
 * Cascade runs live in memory; their runs are stored like any other run.
 */
import { randomUUID } from "node:crypto";
import { mcpToolName, type Cascade, type CascadeRun, type Run, type Site, type Tool } from "@mcpify/contracts";
import { absorbOutputs, matchCascade, planStep } from "@mcpify/autopilot";
import { HttpError, notFound } from "./http.js";
import { prepareInputs } from "./runs/inputs.js";
import type { RunManager } from "./runs/run-manager.js";
import type { Store } from "./store.js";

interface State {
  run: CascadeRun;
  cascade: Cascade;
  /** concept → value; held only in memory for the life of the cascade. */
  details: Record<string, string>;
  dryRun: boolean;
  /** Inputs each step started with (for absorbOutputs). */
  stepInputs: Map<string, { tool: Tool; inputs: Record<string, unknown> }>;
  /** Serialises updates so a step is never advanced twice. */
  chain: Promise<void>;
  /** Runs whose step is already finished (late change events for them are ignored). */
  finished: Set<string>;
}

export interface CascadeDeps {
  store: Pick<Store, "listOfficialTools" | "listSites">;
  runs: Pick<RunManager, "start" | "get" | "onChange">;
  cascades: Cascade[];
}

export class CascadeManager {
  private states = new Map<string, State>();
  private byRunId = new Map<string, State>();

  constructor(private deps: CascadeDeps) {
    deps.runs.onChange((run) => {
      const st = this.byRunId.get(run.id);
      if (st) this.enqueue(st, () => this.observe(st, run));
    });
  }

  list(): Cascade[] {
    return this.deps.cascades;
  }

  match(text: string) {
    return matchCascade(text, this.deps.cascades);
  }

  /** Start a cascade and return it once its first step has paused, finished or needs details. */
  async start(cascadeId: string, details: Record<string, string>, dryRun = false): Promise<CascadeRun> {
    const cascade = this.deps.cascades.find((c) => c.id === cascadeId);
    if (!cascade) throw notFound(`cascade ${cascadeId}`);
    const st: State = {
      cascade, details: { ...details }, dryRun, stepInputs: new Map(), chain: Promise.resolve(), finished: new Set(),
      run: { id: randomUUID(), cascadeId, status: "running", current: 0, runIds: [], startedAt: new Date().toISOString() },
    };
    this.states.set(st.run.id, st);
    await this.enqueue(st, () => this.startStep(st));
    return this.view(st);
  }

  /** Add details the person typed for a cascade waiting for input, then carry on. */
  async continueWith(cascadeRunId: string, extra: Record<string, string>): Promise<CascadeRun> {
    const st = this.mustState(cascadeRunId);
    if (st.run.status !== "awaiting_input" || !st.run.missing?.length) {
      throw new HttpError(409, `cascade ${cascadeRunId} is ${st.run.status}${st.run.status === "awaiting_input" ? " (the current form is waiting for a value: answer that run)" : ""}`);
    }
    for (const [k, v] of Object.entries(extra)) if (v.trim()) st.details[k] = v.trim();
    await this.enqueue(st, () => this.startStep(st));
    return this.view(st);
  }

  get(cascadeRunId: string): CascadeRun & { runs: Run[] } {
    const st = this.mustState(cascadeRunId);
    const runs = st.run.runIds.map((id) => this.deps.runs.get(id)).filter((r): r is Run => r !== undefined);
    return { ...this.view(st), runs };
  }

  /** Resolves when every queued update of this cascade is done (tests, and callers that just answered a run). */
  async settled(cascadeRunId: string): Promise<CascadeRun> {
    const st = this.mustState(cascadeRunId);
    let last: Promise<void>;
    do {
      last = st.chain;
      await last;
    } while (last !== st.chain);
    return this.view(st);
  }

  // ── internals ──────────────────────────────────────────────────────────────
  private enqueue(st: State, fn: () => Promise<void>): Promise<void> {
    st.chain = st.chain.then(fn).catch((e: Error) => {
      console.error(`[cascades] ${st.run.id}: ${e.message}`);
      this.end(st, "failed");
    });
    return st.chain;
  }

  private async startStep(st: State): Promise<void> {
    const step = st.cascade.steps[st.run.current]!;
    const { tool, site } = await this.resolve(step.toolName);
    const plan = planStep(tool, st.details);
    if (plan.missing.length) {
      st.run = { ...st.run, status: "awaiting_input", missing: plan.missingKeys };
      return;
    }
    const { inputs, errors } = prepareInputs(tool, plan.inputs);
    if (errors.length) {
      // a saved detail does not fit this form (wrong format or option): ask the person for it
      st.run = { ...st.run, status: "awaiting_input", missing: errors.map((e) => e.split(" ")[0]!) };
      return;
    }
    st.run = { ...st.run, status: "running", missing: undefined };
    const run = await this.deps.runs.start({ tool, site, inputs, mode: "owner", dryRun: st.dryRun });
    st.run = { ...st.run, runIds: [...st.run.runIds, run.id] };
    st.stepInputs.set(run.id, { tool, inputs });
    this.byRunId.set(run.id, st);
    await this.observe(st, run);
  }

  /** Move the cascade along when its current run pauses or ends. */
  private async observe(st: State, run: Run): Promise<void> {
    if (st.run.runIds.at(-1) !== run.id || st.finished.has(run.id) || st.run.endedAt) return; // an older step, or the cascade is over
    switch (run.status) {
      case "running":
        st.run = { ...st.run, status: "running" };
        return;
      case "awaiting_confirmation":
        st.run = { ...st.run, status: "awaiting_seal" };
        return;
      case "awaiting_user_input":
        st.run = { ...st.run, status: "awaiting_input", missing: undefined };
        return;
      case "succeeded":
      case "dry_run_complete": {
        st.finished.add(run.id);
        const used = st.stepInputs.get(run.id)!;
        st.details = absorbOutputs(used.tool, st.details, used.inputs, run.outputs);
        this.byRunId.delete(run.id);
        if (st.run.current + 1 >= st.cascade.steps.length) return this.end(st, "succeeded");
        st.run = { ...st.run, current: st.run.current + 1 };
        return this.startStep(st);
      }
      case "stopped":
        return this.end(st, "cancelled");
      default: // failed, repair_pending: earlier steps keep their receipts
        return this.end(st, "failed");
    }
  }

  private end(st: State, status: CascadeRun["status"]) {
    st.run = { ...st.run, status, missing: undefined, endedAt: new Date().toISOString() };
    st.details = {}; // nothing personal is kept once the cascade is over
  }

  private async resolve(toolName: string): Promise<{ tool: Tool; site: Site }> {
    const [tools, sites] = await Promise.all([this.deps.store.listOfficialTools({ status: "approved" }), this.deps.store.listSites()]);
    for (const tool of tools) {
      const site = sites.find((s) => s.id === tool.siteId);
      if (site && mcpToolName(site, tool) === toolName) return { tool, site };
    }
    throw new HttpError(409, `the cascade needs ${toolName}, which is not an approved tool`);
  }

  private mustState(id: string): State {
    const st = this.states.get(id);
    if (!st) throw notFound(`cascade run ${id}`);
    return st;
  }

  private view(st: State): CascadeRun {
    return { ...st.run };
  }
}
