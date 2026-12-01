import { randomUUID } from "node:crypto";
import {
  HUB_CREDITS,
  ToolSchema,
  adoptedCreatedFrom,
  adoptedFrom,
  type AdoptResult,
  type SiteCatalog,
  hubMcpToolName,
  mcpToolName,
  type HubCredit,
  type HubFix,
  type HubHealth,
  type HubLeader,
  type HubListingView,
  type HubMcpEntry,
  type HubRequest,
  type PublishBody,
  type Run,
  type Tool,
} from "@mcpify/contracts";
import { HttpError, found } from "../http.js";
import { prepareInputs } from "../runs/inputs.js";
import type { RunManager } from "../runs/run-manager.js";
import type { Store } from "../store.js";
import { mustTool } from "../tools-service.js";
import { isMaintainer } from "./auth.js";
import type { FixRow, HubStore, ListingRow, RequestRow, UserRow } from "./store.js";

export interface ListQuery {
  q?: string;
  sort?: "stars" | "new" | "runs";
  author?: string;
}

const iso = (s: string) => new Date(s).toISOString();

/** MCPify Hub: community tools published from compiled drafts, checked by dry runs, starred, installed, fixed, rewarded. */
export class HubService {
  /** Health checks open a browser each, so they run one at a time. */
  private checkQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private store: Store,
    private hub: HubStore,
    private runs: RunManager,
    /** Start a health check automatically after publish/fix (tests turn it off and call check()). */
    private autoCheck = true,
  ) {}

  // ── reading ────────────────────────────────────────────────────────────────
  async list(viewer: UserRow | undefined, query: ListQuery = {}): Promise<HubListingView[]> {
    const views = await this.views(await this.hub.listings(), viewer);
    const q = query.q?.trim().toLowerCase();
    const hit = (v: HubListingView) =>
      !q || [v.tool.title, v.tool.name, v.summary, v.site.name, v.site.slug, v.author, ...v.tags].some((s) => s.toLowerCase().includes(q));
    const out = views.filter((v) => hit(v) && (!query.author || v.author === query.author));
    if (query.sort === "new") return out;
    const key = query.sort === "runs" ? (v: HubListingView) => v.runs : (v: HubListingView) => v.stars;
    return out.sort((a, b) => key(b) - key(a) || b.publishedAt.localeCompare(a.publishedAt));
  }

  async get(viewer: UserRow | undefined, toolId: string): Promise<HubListingView> {
    const row = found(await this.hub.listing(toolId), `Hub tool ${toolId}`);
    return (await this.views([row], viewer))[0]!;
  }

  private async views(rows: ListingRow[], viewer?: UserRow): Promise<HubListingView[]> {
    const [stars, installs, usage, authors, sites, starred, installed, adopted] = await Promise.all([
      this.hub.starCounts(),
      this.hub.installCounts(),
      this.hub.usageCounts(rows),
      this.hub.usersByIds(rows.map((r) => r.authorId)),
      this.store.listSites(),
      viewer ? this.hub.starredBy(viewer.id) : new Set<string>(),
      viewer ? this.hub.installedBy(viewer.id) : new Set<string>(),
      this.adoptions(),
    ]);
    const siteById = new Map(sites.map((s) => [s.id, s]));
    const out: HubListingView[] = [];
    for (const r of rows) {
      const tool = await this.store.latestTool(r.toolId);
      const site = tool && siteById.get(tool.siteId);
      const author = authors.get(r.authorId);
      if (!tool || !site || !author) continue;
      out.push({
        toolId: r.toolId,
        author: author.login,
        ...(author.avatarUrl ? { authorAvatarUrl: author.avatarUrl } : {}),
        summary: r.summary,
        tags: r.tags,
        exampleInputs: r.exampleInputs,
        verified: r.verified,
        ...(r.verifiedBy ? { verifiedBy: r.verifiedBy } : {}),
        ...(r.requestId ? { requestId: r.requestId } : {}),
        health: r.health,
        stars: stars.get(r.toolId) ?? 0,
        installs: installs.get(r.toolId) ?? 0,
        runs: usage.get(r.toolId) ?? 0,
        publishedAt: iso(r.publishedAt),
        tool,
        site,
        starredByMe: starred.has(r.toolId),
        installedByMe: installed.has(r.toolId),
        ...(adopted.has(r.toolId) ? { adoptedAs: adopted.get(r.toolId) } : {}),
      });
    }
    return out;
  }

  /** Hub tool id → the approved official tool a site owner made from it. */
  private async adoptions(): Promise<Map<string, string>> {
    const official = await this.store.listOfficialTools({ status: "approved" });
    const out = new Map<string, string>();
    for (const t of official) {
      const from = adoptedFrom(t);
      if (from) out.set(from, t.id);
    }
    return out;
  }

  // ── per-website catalog + adopting (§22) ───────────────────────────────────
  /** Every MCP tool of one website: official ones (with the name agents see) and community ones. */
  async catalog(viewer: UserRow | undefined, siteId: string): Promise<SiteCatalog> {
    const site = found(await this.store.getSite(siteId), `site ${siteId}`);
    const [official, community] = await Promise.all([this.store.listOfficialTools({ siteId }), this.list(viewer)]);
    return {
      site,
      official: official.map((tool) => {
        const from = adoptedFrom(tool);
        return { tool, mcpName: mcpToolName(site, tool), ...(from ? { adoptedFrom: from } : {}) };
      }),
      community: community.filter((v) => v.site.id === siteId),
    };
  }

  /**
   * "Add to my website": an official copy of a Hub tool (new id, approved, same steps/inputs/outputs).
   * Owner endpoints have no auth of their own, so this needs a Hub maintainer session (like verify).
   */
  async adopt(viewer: UserRow, toolId: string, siteId: string): Promise<AdoptResult> {
    if (!isMaintainer(viewer)) throw new HttpError(403, "only Hub maintainers (site owners) can add Hub tools to a website");
    const listing = found(await this.hub.listing(toolId), `Hub tool ${toolId}`);
    const source = await mustTool(this.store, toolId);
    const site = found(await this.store.getSite(siteId), `site ${siteId}`);
    if (source.siteId !== site.id) throw new HttpError(400, `this tool was recorded for another website, not ${site.name}`);
    const official = await this.store.listOfficialTools({ siteId, status: "approved" });
    if (official.some((t) => adoptedFrom(t) === toolId)) throw new HttpError(409, `"${source.title}" is already on ${site.name}`);
    const clash = official.find((t) => t.name === source.name);
    if (clash) {
      throw new HttpError(409, `${site.name} already has an official tool named "${source.name}" ("${clash.title}"); disable it first to use the Hub version`);
    }
    const now = new Date().toISOString();
    const parsed = ToolSchema.safeParse({ ...source, id: randomUUID(), version: 1, status: "approved", createdFrom: adoptedCreatedFrom(toolId), createdAt: now, updatedAt: now });
    if (!parsed.success) throw new HttpError(400, "the adopted tool is invalid", parsed.error.issues);
    const tool = await this.store.insertToolVersion(parsed.data);
    const author = await this.hub.userById(listing.authorId);
    await this.hub.award(`adopt:${toolId}:${siteId}`, listing.authorId, HUB_CREDITS.adopted, `"${source.title}" was added to ${site.name} by the site owner`, toolId);
    await this.store.audit({
      siteId, toolId: tool.id, actor: "owner", action: "hub.adopted",
      detail: `${tool.name} from Hub tool ${toolId} by ${author?.login ?? "unknown"} (added by ${viewer.login})`,
    });
    return { tool, listing: await this.get(viewer, toolId) };
  }

  // ── publishing + health checks ─────────────────────────────────────────────
  /** Publish a compiled draft as a community tool. It becomes runnable, but only as dry runs until verified. */
  async publish(viewer: UserRow, body: PublishBody): Promise<HubListingView> {
    const draft = await mustTool(this.store, body.draftToolId);
    if (draft.status !== "draft") throw new HttpError(409, `only draft tools can be published (this one is ${draft.status})`);
    if (await this.hub.listing(draft.id)) throw new HttpError(409, "this draft is already published");
    // one tool per (author, site, task name), so personal MCP names (`slug__name__author`) stay unique
    for (const l of (await this.hub.listings()).filter((x) => x.authorId === viewer.id)) {
      const other = await this.store.latestTool(l.toolId);
      if (other?.siteId === draft.siteId && other.name === draft.name) {
        throw new HttpError(409, `you already published "${draft.name}" for this site: propose this draft as a fix to it instead (new version)`);
      }
    }
    if (body.requestId) {
      const req = found(await this.hub.request(body.requestId), `request ${body.requestId}`);
      if (req.status !== "open") throw new HttpError(409, "that request is already fulfilled");
    }
    await this.store.setToolStatus(draft, "approved");
    await this.hub.insertListing({
      toolId: draft.id,
      authorId: viewer.id,
      summary: body.summary,
      tags: body.tags.map((t) => t.toLowerCase()),
      exampleInputs: body.exampleInputs,
      requestId: body.requestId ?? null,
      health: { status: "unchecked" },
    });
    await this.store.audit({ siteId: draft.siteId, toolId: draft.id, actor: "user", action: "hub.published", detail: `${draft.name} by ${viewer.login}` });
    if (this.autoCheck) void this.check(draft.id).catch(() => undefined);
    return this.get(viewer, draft.id);
  }

  /** Health check: a dry run with the listing's example inputs. Passing the first time pays the publish (and request) credits. */
  check(toolId: string): Promise<HubHealth> {
    const next = this.checkQueue.then(() => this.runCheck(toolId));
    this.checkQueue = next.catch(() => undefined);
    return next;
  }

  private async runCheck(toolId: string): Promise<HubHealth> {
    const listing = found(await this.hub.listing(toolId), `Hub tool ${toolId}`);
    const tool = await mustTool(this.store, toolId);
    const site = found(await this.store.getSite(tool.siteId), `site ${tool.siteId}`);
    await this.hub.setHealth(toolId, { ...listing.health, status: "checking" });
    const now = () => new Date().toISOString();
    const { inputs, errors } = prepareInputs(tool, listing.exampleInputs);
    if (errors.length) {
      const health: HubHealth = { status: "needs_input", checkedAt: now(), detail: `Example inputs: ${errors.join("; ")}` };
      await this.hub.setHealth(toolId, health);
      return health;
    }
    let run: Run;
    try {
      run = await this.runs.start({ tool, site, inputs, mode: "owner", dryRun: true });
      if (run.status === "awaiting_confirmation" || run.status === "awaiting_user_input") run = await this.runs.cancel(run.id).then(() => run);
    } catch (e) {
      const health: HubHealth = { status: "failing", checkedAt: now(), detail: (e as Error).message };
      await this.hub.setHealth(toolId, health);
      return health;
    }
    const health = healthOf(run, tool);
    await this.hub.setHealth(toolId, health, run.id);
    await this.store.audit({ siteId: tool.siteId, toolId, runId: run.id, actor: "system", action: "hub.checked", detail: health.status });
    if (health.status === "passing") await this.payForPassing(listing, tool);
    return health;
  }

  private async payForPassing(listing: ListingRow, tool: Tool): Promise<void> {
    await this.hub.award(`publish:${tool.id}`, listing.authorId, HUB_CREDITS.published, `Published "${tool.title}" (health check passed)`, tool.id);
    if (!listing.requestId) return;
    const req = await this.hub.request(listing.requestId);
    if (req?.status !== "open") return;
    await this.hub.fulfilRequest(req.id, tool.id);
    await this.hub.award(`request:${req.id}`, listing.authorId, req.reward, `Fulfilled the request "${req.title}"`, tool.id);
  }

  async verify(viewer: UserRow, toolId: string): Promise<HubListingView> {
    if (!isMaintainer(viewer)) throw new HttpError(403, "only Hub maintainers can verify tools");
    const listing = found(await this.hub.listing(toolId), `Hub tool ${toolId}`);
    const tool = await mustTool(this.store, toolId);
    if (listing.health.status !== "passing") throw new HttpError(409, "a tool must pass its health check before it can be verified");
    await this.hub.setVerified(toolId, viewer.login);
    await this.hub.award(`verify:${toolId}`, listing.authorId, HUB_CREDITS.verified, `"${tool.title}" was verified by ${viewer.login}`, toolId);
    await this.store.audit({ siteId: tool.siteId, toolId, actor: "owner", action: "hub.verified", detail: viewer.login });
    return this.get(viewer, toolId);
  }

  // ── stars + installs ───────────────────────────────────────────────────────
  async star(viewer: UserRow, toolId: string, on: boolean): Promise<HubListingView> {
    const listing = found(await this.hub.listing(toolId), `Hub tool ${toolId}`);
    if (listing.authorId === viewer.id) throw new HttpError(400, "you cannot star your own tool");
    await this.hub.setStar(viewer.id, toolId, on);
    const key = `star:${viewer.id}:${toolId}`;
    if (on) await this.hub.award(key, listing.authorId, HUB_CREDITS.star, `Star from ${viewer.login}`, toolId);
    else await this.hub.revoke(key);
    return this.get(viewer, toolId);
  }

  async install(viewer: UserRow, toolId: string, on: boolean): Promise<HubListingView> {
    found(await this.hub.listing(toolId), `Hub tool ${toolId}`);
    await this.hub.setInstall(viewer.id, toolId, on);
    return this.get(viewer, toolId);
  }

  // ── fixes ──────────────────────────────────────────────────────────────────
  /** Propose a re-recorded draft as the new version of a listed tool (like a pull request). */
  async proposeFix(viewer: UserRow, toolId: string, body: { draftToolId: string; note: string }): Promise<HubFix> {
    const target = await mustTool(this.store, toolId);
    found(await this.hub.listing(toolId), `Hub tool ${toolId}`);
    const draft = await mustTool(this.store, body.draftToolId);
    if (draft.status !== "draft") throw new HttpError(409, "a fix must be a draft tool (compile a new recording)");
    if (draft.siteId !== target.siteId) throw new HttpError(400, "the fix was recorded on a different site");
    if (await this.hub.listing(draft.id)) throw new HttpError(409, "that draft is already published as its own tool");
    const row = await this.hub.insertFix({ id: randomUUID(), toolId, draftToolId: draft.id, authorId: viewer.id, note: body.note, status: "open" });
    await this.store.audit({ siteId: target.siteId, toolId, actor: "user", action: "hub.fix_proposed", detail: `by ${viewer.login}` });
    return this.fixView(row, viewer);
  }

  async fixes(toolId: string): Promise<HubFix[]> {
    const rows = await this.hub.fixesOf(toolId);
    const users = await this.hub.usersByIds(rows.map((r) => r.authorId));
    return rows.map((r) => fixOf(r, users.get(r.authorId)?.login ?? "unknown"));
  }

  /** The tool's author or a maintainer accepts (tool gets the fix's steps as version+1) or rejects. */
  async decideFix(viewer: UserRow, fixId: string, accept: boolean): Promise<HubFix> {
    const fix = found(await this.hub.fix(fixId), `fix ${fixId}`);
    if (fix.status !== "open") throw new HttpError(409, `this fix is already ${fix.status}`);
    const listing = found(await this.hub.listing(fix.toolId), `Hub tool ${fix.toolId}`);
    if (listing.authorId !== viewer.id && !isMaintainer(viewer)) throw new HttpError(403, "only the tool's author or a maintainer can decide on fixes");
    const target = await mustTool(this.store, fix.toolId);
    if (accept) {
      const draft = await mustTool(this.store, fix.draftToolId);
      const parsed = ToolSchema.safeParse({
        ...target,
        version: target.version + 1,
        updatedAt: new Date().toISOString(),
        startUrl: draft.startUrl,
        steps: draft.steps,
        inputSchema: draft.inputSchema,
        outputs: draft.outputs,
      });
      if (!parsed.success) throw new HttpError(400, "the fixed tool is invalid", parsed.error.issues);
      await this.store.insertToolVersion(parsed.data);
      await this.store.setToolStatus(draft, "disabled");
      if (fix.authorId !== listing.authorId) {
        await this.hub.award(`fix:${fix.id}`, fix.authorId, HUB_CREDITS.fixAccepted, `Your fix to "${target.title}" was accepted`, target.id);
      }
      if (this.autoCheck) void this.check(target.id).catch(() => undefined);
    }
    const row = await this.hub.decideFix(fix.id, accept ? "accepted" : "rejected");
    await this.store.audit({ siteId: target.siteId, toolId: target.id, actor: "user", action: accept ? "hub.fix_accepted" : "hub.fix_rejected", detail: `by ${viewer.login}` });
    return this.fixView(row, viewer);
  }

  private async fixView(row: FixRow, viewer: UserRow): Promise<HubFix> {
    const author = row.authorId === viewer.id ? viewer : await this.hub.userById(row.authorId);
    return fixOf(row, author?.login ?? "unknown");
  }

  // ── requests ───────────────────────────────────────────────────────────────
  async createRequest(viewer: UserRow, body: { siteUrl: string; title: string; detail: string }): Promise<HubRequest> {
    const row = await this.hub.insertRequest({ id: randomUUID(), ...body, authorId: viewer.id, reward: HUB_CREDITS.request });
    return requestOf(row, viewer.login);
  }

  async requests(): Promise<HubRequest[]> {
    const rows = await this.hub.requests();
    const users = await this.hub.usersByIds(rows.map((r) => r.authorId));
    return rows.map((r) => requestOf(r, users.get(r.authorId)?.login ?? "unknown"));
  }

  // ── credits ────────────────────────────────────────────────────────────────
  /** Ledger entries plus computed usage credits (paused while a tool's health check fails). */
  async creditsOf(userId: string): Promise<{ credits: number; ledger: HubCredit[] }> {
    const [rows, listed] = await Promise.all([this.hub.ledger(userId), this.hub.listings()]);
    const mine = listed.filter((l) => l.authorId === userId);
    const usage = await this.hub.usageCounts(mine);
    const ledger: HubCredit[] = rows.map((r) => ({ amount: r.amount, reason: r.reason, at: iso(r.at), ...(r.toolId ? { toolId: r.toolId } : {}) }));
    for (const l of mine) {
      const n = usage.get(l.toolId) ?? 0;
      if (!n) continue;
      const paused = l.health.status === "failing";
      const tool = await this.store.latestTool(l.toolId);
      ledger.push({
        amount: paused ? 0 : Math.min(n * HUB_CREDITS.run, HUB_CREDITS.runCap),
        reason: `${n} successful run${n === 1 ? "" : "s"} of "${tool?.title ?? l.toolId}"${paused ? " (paused: health check failing)" : ""}`,
        toolId: l.toolId,
        at: new Date().toISOString(),
      });
    }
    return { credits: ledger.reduce((s, e) => s + e.amount, 0), ledger };
  }

  async leaderboard(): Promise<HubLeader[]> {
    const [listed, credits, stars] = await Promise.all([this.hub.listings(), this.hub.allCredits(), this.hub.starCounts()]);
    const ids = new Set([...listed.map((l) => l.authorId), ...credits.map((c) => c.userId)]);
    const users = await this.hub.usersByIds([...ids]);
    const rows: HubLeader[] = [];
    for (const id of ids) {
      const u = users.get(id);
      if (!u) continue;
      const mine = listed.filter((l) => l.authorId === id);
      rows.push({
        login: u.login,
        ...(u.avatarUrl ? { avatarUrl: u.avatarUrl } : {}),
        credits: (await this.creditsOf(id)).credits,
        tools: mine.length,
        stars: mine.reduce((s, l) => s + (stars.get(l.toolId) ?? 0), 0),
      });
    }
    return rows.sort((a, b) => b.credits - a.credits || b.stars - a.stars || a.login.localeCompare(b.login));
  }

  // ── personal MCP catalog ───────────────────────────────────────────────────
  /** Official approved tools + the user's installed Hub tools (community names carry the author; unverified = preview only). */
  async mcpCatalog(mcpKey: string): Promise<HubMcpEntry[]> {
    const user = await this.hub.userByMcpKey(mcpKey);
    if (!user) throw new HttpError(404, "unknown MCP key (it may have been rotated)");
    const [sites, approved, listed, installed] = await Promise.all([
      this.store.listSites(),
      this.store.listLatestTools({ status: "approved" }),
      this.hub.listings(),
      this.hub.installedBy(user.id),
    ]);
    const siteById = new Map(sites.map((s) => [s.id, s]));
    const listing = new Map(listed.map((l) => [l.toolId, l]));
    const authors = await this.hub.usersByIds(listed.map((l) => l.authorId));
    const out: HubMcpEntry[] = [];
    for (const tool of approved) {
      const site = siteById.get(tool.siteId);
      if (!site) continue;
      const l = listing.get(tool.id);
      if (!l) {
        out.push({ mcpName: mcpToolName(site, tool), tool, site, previewOnly: false });
        continue;
      }
      const author = authors.get(l.authorId)?.login;
      if (!installed.has(tool.id) || !author) continue;
      out.push({ mcpName: hubMcpToolName(site, tool, author), tool, site, previewOnly: !l.verified, author });
    }
    return out;
  }
}

function healthOf(run: Run, tool: Tool): HubHealth {
  const base = { checkedAt: new Date().toISOString(), runId: run.id };
  const intent = (id?: string) => tool.steps.find((s) => s.id === id)?.intent ?? id;
  switch (run.status) {
    case "dry_run_complete":
    case "succeeded":
      return { ...base, status: "passing", detail: `${run.trace.filter((t) => t.status === "passed").length} steps verified in a dry run` };
    case "awaiting_user_input":
      return { ...base, status: "needs_input", detail: `The check stopped at "${intent(run.need?.stepId)}": it needs a person (login, OTP or CAPTCHA) before anything can be checked` };
    case "awaiting_confirmation":
      return { ...base, status: "passing", detail: "Every step before the first confirmation passed" };
    default: {
      const err = run.trace.find((t) => t.status === "failed")?.error;
      return { ...base, status: "failing", detail: `Failed at "${intent(run.failedStepId)}"${err ? `: ${err}` : ""}` };
    }
  }
}

function fixOf(r: FixRow, author: string): HubFix {
  return {
    id: r.id, toolId: r.toolId, draftToolId: r.draftToolId, author, note: r.note, status: r.status, createdAt: iso(r.createdAt),
    ...(r.decidedAt ? { decidedAt: iso(r.decidedAt) } : {}),
  };
}

function requestOf(r: RequestRow, author: string): HubRequest {
  return {
    id: r.id, siteUrl: r.siteUrl, title: r.title, detail: r.detail, author, reward: r.reward, status: r.status, createdAt: iso(r.createdAt),
    ...(r.fulfilledBy ? { fulfilledBy: r.fulfilledBy } : {}),
  };
}
