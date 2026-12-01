/**
 * Portal Watchdog (01-CONTRACTS §21): canary DRY runs of every approved official tool, one at a time, with obviously
 * fake inputs. Self-repair fixes small portal changes before a citizen meets them; the latest health per tool is kept
 * in memory for the Portal Weather board. A canary never sends anything: every run here is a dry run.
 */
import { mcpToolName, type PortalHealth, type RepairProposal, type Run, type Site, type Tool } from "@mcpify/contracts";
import { canaryInputs, healthFromRun } from "@mcpify/repair";
import { prepareInputs } from "./runs/inputs.js";
import type { RunManager } from "./runs/run-manager.js";
import type { Store } from "./store.js";

export interface WatchdogDeps {
  store: Pick<Store, "listOfficialTools" | "listSites" | "listRepairs">;
  /** A run manager for canaries (the API gives the watchdog its own headless one). */
  runs: Pick<RunManager, "start" | "cancel">;
  /** Known-good demo inputs per MCP tool name (fixtures/canaries.json), e.g. a demo bus pass the portal recognises. */
  canaries?: Record<string, Record<string, unknown>>;
  /** Also canary tools on real third-party sites (`mode: user_only`); still dry runs. Default off. */
  realSites?: boolean;
}

export class Watchdog {
  private health = new Map<string, PortalHealth>();
  private chain: Promise<unknown> = Promise.resolve();
  private timer?: NodeJS.Timeout;

  constructor(private deps: WatchdogDeps) {}

  /** Check every tool every `ms` (0 = off). The first check starts after one interval. */
  startTimer(ms: number): void {
    if (ms <= 0) return;
    this.timer = setInterval(() => void this.check().catch((e: Error) => console.error(`[watchdog] ${e.message}`)), ms);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  /** Latest health of every approved tool ("unknown" until its first check). */
  async list(): Promise<PortalHealth[]> {
    const targets = await this.targets();
    return targets.map(({ tool, site }) => this.health.get(tool.id) ?? { toolId: tool.id, toolName: tool.name, siteName: site.name, status: "unknown" as const });
  }

  /** Run the canary now (all tools, or one), one tool at a time; resolves with the board. */
  check(toolId?: string): Promise<PortalHealth[]> {
    const next = this.chain.then(async () => {
      for (const t of await this.targets()) if (!toolId || t.tool.id === toolId) await this.checkOne(t.tool, t.site);
      return this.list();
    });
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async targets(): Promise<{ tool: Tool; site: Site }[]> {
    const [tools, sites] = await Promise.all([this.deps.store.listOfficialTools({ status: "approved" }), this.deps.store.listSites()]);
    return tools.flatMap((tool) => {
      const site = sites.find((s) => s.id === tool.siteId);
      if (!site || (site.mode === "user_only" && !this.deps.realSites)) return [];
      return [{ tool, site }];
    });
  }

  private async checkOne(tool: Tool, site: Site): Promise<void> {
    const overrides = this.deps.canaries?.[mcpToolName(site, tool)] ?? {};
    const { inputs, errors } = prepareInputs(tool, canaryInputs(tool, overrides));
    const base = { toolId: tool.id, toolName: tool.name, siteName: site.name, lastCheckAt: new Date().toISOString() };
    if (errors.length) {
      this.health.set(tool.id, { ...base, status: "red", note: `The canary could not build test inputs: ${errors.join("; ")}` });
      return;
    }
    let run: Run;
    try {
      run = await this.deps.runs.start({ tool, site, inputs, mode: "owner", dryRun: true });
    } catch (e) {
      this.health.set(tool.id, { ...base, status: "red", note: `The canary could not start: ${(e as Error).message}` });
      return;
    }
    if (run.status.startsWith("awaiting")) await this.deps.runs.cancel(run.id).catch(() => undefined); // a person's step: stop here
    const proposal = await this.proposalFor(tool.id, run);
    const { status, note } = healthFromRun(run, proposal, tool);
    this.health.set(tool.id, { ...base, status, note, lastRunId: run.id, ...(proposal ? { repairId: proposal.id } : {}) });
    console.log(`[watchdog] ${tool.name}: ${status}${note ? ` (${note})` : ""}`);
  }

  /** The repair this canary run filed, if any (newest proposal for the tool since the run started). */
  private async proposalFor(toolId: string, run: Run): Promise<RepairProposal | undefined> {
    const all = await this.deps.store.listRepairs();
    return all.find((p) => p.toolId === toolId && p.createdAt >= run.startedAt);
  }
}
