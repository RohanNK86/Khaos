import { mkdtempSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import type { HubCredit, HubFix, HubHealth, HubLeader, HubListingView, HubMcpEntry, HubMe, HubRequest, HubSession, Run, Site, Tool } from "@mcpify/contracts";
import { createScholarshipPortal } from "@mcpify/portals";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { createApi, type Api } from "../src/app.js";
import { dropDatabase, recreateDatabase } from "../src/db/client.js";
import { loadFixtures } from "../src/seed.js";
import { GOLDEN_APPLY } from "./helpers.js";

process.env.LLM_DISABLED = "1";
const DB = "mcpify_test_api_hub";
let portal: Server, base: string, api: Api;

beforeAll(async () => {
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;
  portal = createScholarshipPortal().listen(0);
  const a = portal.address();
  base = `http://localhost:${typeof a === "object" && a ? a.port : 0}`;
  const dir = mkdtempSync(join(tmpdir(), "mcpify-hub-"));
  api = await createApi({
    databaseUrl: await recreateDatabase(DB), headless: true, selfRepair: false, hubAutoCheck: false,
    blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")),
    fixtures: () => loadFixtures((raw) => raw.replaceAll("http://localhost:5101", base)),
  });
}, 60_000);
afterAll(async () => {
  await api?.close();
  await dropDatabase(DB);
  portal?.close();
});

type Who = string | undefined;
const call = async <T>(method: "GET" | "POST", url: string, token?: Who, payload?: unknown) => {
  const r = await api.app.inject({ method, url, ...(payload !== undefined ? { payload: payload as object } : {}), headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.statusCode, body: (r.body ? r.json() : undefined) as T, headers: r.headers };
};
const login = async (name: string) => (await call<HubSession>("POST", "/hub/auth/dev", undefined, { login: name })).body.token;

/** Example inputs: dummy data only. */
const EXAMPLE = {
  applicant_name: "Asha Demo", date_of_birth: "2005-04-12", gender: "Female", mobile: "9876543210", email: "asha.demo@example.com",
  course: "B.Sc", year_of_study: "2nd Year", institution_name: "Demo Government College", annual_income: "180000", category: "OBC", declaration: "true",
};

/** A compiled draft, as the compiler would post it: a copy of the golden apply tool. */
async function draft(intentSuffix = "", name?: string): Promise<Tool> {
  const { body: golden } = await call<Tool>("GET", `/tools/${GOLDEN_APPLY}`);
  const { id: _i, createdAt: _c, updatedAt: _u, version: _v, status: _s, ...body } = golden;
  const steps = body.steps.map((s, i) => (i === 0 ? { ...s, intent: s.intent + intentSuffix } : s));
  return (await call<Tool>("POST", "/tools", undefined, { ...body, ...(name ? { name } : {}), steps })).body;
}

let asha: string, ravi: string, listed: HubListingView;

describe("sign-in", () => {
  test("local sign-in is on when GitHub is not configured; writes need a session", async () => {
    expect((await call("GET", "/hub/auth/config")).body).toEqual({ github: false, dev: true });
    asha = await login("asha");
    ravi = await login("ravi");
    expect((await call<HubMe>("GET", "/hub/me", asha)).body).toMatchObject({ user: { login: "asha" }, maintainer: true, credits: 0 });
    expect((await call("GET", "/hub/me")).status).toBe(401);
    expect((await call("POST", "/hub/tools", undefined, { draftToolId: "x", summary: "x" })).status).toBe(401);
    expect((await call("POST", "/hub/auth/dev", undefined, { login: "bad name!" })).status).toBe(400);
  });
});

describe("publish, check, guards", () => {
  test("publishing a draft lists it; only drafts, only once", async () => {
    const d = await draft();
    const r = await call<HubListingView>("POST", "/hub/tools", asha, { draftToolId: d.id, summary: "Apply for the state scholarship", tags: ["Scholarship", "students"], exampleInputs: EXAMPLE });
    expect(r.status).toBe(200);
    listed = r.body;
    expect(listed).toMatchObject({ author: "asha", verified: false, health: { status: "unchecked" }, stars: 0, tags: ["scholarship", "students"], tool: { status: "approved" } });
    expect((await call("POST", "/hub/tools", asha, { draftToolId: d.id, summary: "again" })).status).toBe(409);
    expect((await call("POST", "/hub/tools", asha, { draftToolId: GOLDEN_APPLY, summary: "not a draft" })).status).toBe(409);
  });

  test("community tools never replace or join the site's official tools", async () => {
    const official = (await call<Tool[]>("GET", "/tools?status=approved&scope=official")).body.map((t) => t.id);
    expect(official).toContain(GOLDEN_APPLY);
    expect(official).not.toContain(listed.toolId);
    const manifest = (await call<{ tools: Tool[] }>("GET", `/sites/manifest?origin=${base}`)).body.tools.map((t) => t.id);
    expect(manifest).not.toContain(listed.toolId);
    expect((await call<Tool>("GET", `/tools/${GOLDEN_APPLY}`)).body.status).toBe("approved");
  });

  test("health check: a real dry run with the example inputs; passing pays the publish credits", async () => {
    const h = await call<HubHealth>("POST", `/hub/tools/${listed.toolId}/check`, asha);
    expect(h.body).toMatchObject({ status: "passing", runId: expect.any(String) });
    const me = (await call<HubMe>("GET", "/hub/me", asha)).body;
    expect(me.credits).toBe(50);
    expect(me.ledger.map((e: HubCredit) => e.reason).join()).toMatch(/Published/);
    expect((await call("POST", `/hub/tools/${listed.toolId}/check`, ravi)).status).toBe(200); // ravi is a maintainer in local mode
  }, 120_000);

  test("unverified community tools are forced to dry runs, and the run counts as usage (not the checks)", async () => {
    const r = await call<Run>("POST", "/runs", undefined, { toolId: listed.toolId, inputs: EXAMPLE, mode: "owner", dryRun: false });
    expect(r.body).toMatchObject({ dryRun: true, status: "dry_run_complete" });
    expect((await call<HubListingView>("GET", `/hub/tools/${listed.toolId}`)).body.runs).toBe(1);
    expect((await call<HubMe>("GET", "/hub/me", asha)).body.credits).toBe(51);
  }, 120_000);
});

describe("stars, installs, personal MCP, verify", () => {
  test("stars pay the author; no self-stars; unstar takes the credit back", async () => {
    expect((await call("POST", `/hub/tools/${listed.toolId}/star`, asha, { on: true })).status).toBe(400);
    const s = await call<HubListingView>("POST", `/hub/tools/${listed.toolId}/star`, ravi, { on: true });
    expect(s.body).toMatchObject({ stars: 1, starredByMe: true });
    expect((await call<HubMe>("GET", "/hub/me", asha)).body.credits).toBe(56);
    await call("POST", `/hub/tools/${listed.toolId}/star`, ravi, { on: false });
    expect((await call<HubMe>("GET", "/hub/me", asha)).body.credits).toBe(51);
    await call("POST", `/hub/tools/${listed.toolId}/star`, ravi, { on: true });
  });

  test("install adds the tool to my personal MCP catalog as a preview-only community tool", async () => {
    const key = (await call<HubMe>("GET", "/hub/me", ravi)).body.mcpKey;
    const before = (await call<HubMcpEntry[]>("GET", `/hub/mcp/${key}`)).body;
    expect(before.map((e) => e.mcpName)).toContain("scholarship__apply_scholarship");
    expect(before.some((e) => e.tool.id === listed.toolId)).toBe(false);
    expect((await call<HubListingView>("POST", `/hub/tools/${listed.toolId}/install`, ravi, {})).body.installedByMe).toBe(true);
    const mine = (await call<HubMcpEntry[]>("GET", `/hub/mcp/${key}`)).body.find((e) => e.tool.id === listed.toolId);
    expect(mine).toMatchObject({ mcpName: "scholarship__apply_scholarship__asha", previewOnly: true, author: "asha" });
    expect((await call("GET", "/hub/mcp/not-a-real-key-123")).status).toBe(404);
  });

  test("a maintainer verifies a passing tool: full runs allowed, author paid", async () => {
    const v = await call<HubListingView>("POST", `/hub/tools/${listed.toolId}/verify`, ravi);
    expect(v.body).toMatchObject({ verified: true, verifiedBy: "ravi" });
    const key = (await call<HubMe>("GET", "/hub/me", ravi)).body.mcpKey;
    expect((await call<HubMcpEntry[]>("GET", `/hub/mcp/${key}`)).body.find((e) => e.tool.id === listed.toolId)?.previewOnly).toBe(false);
    expect((await call<HubMe>("GET", "/hub/me", asha)).body.credits).toBe(156);
  });
});

describe("fixes, requests, leaderboard", () => {
  test("a fix is a re-recorded draft; accepting makes it the next version and pays the fixer", async () => {
    const d = await draft(" (re-recorded)");
    const f = await call<HubFix>("POST", `/hub/tools/${listed.toolId}/fixes`, ravi, { draftToolId: d.id, note: "The site renamed a field" });
    expect(f.body).toMatchObject({ status: "open", author: "ravi" });
    const done = await call<HubFix>("POST", `/hub/fixes/${f.body.id}/decide`, asha, { accept: true });
    expect(done.body.status).toBe("accepted");
    const tool = (await call<Tool>("GET", `/tools/${listed.toolId}`)).body;
    expect(tool).toMatchObject({ version: 2, status: "approved" });
    expect(tool.steps[0]!.intent).toMatch(/re-recorded/);
    expect((await call<Tool>("GET", `/tools/${d.id}`)).body.status).toBe("disabled");
    expect((await call<HubMe>("GET", "/hub/me", ravi)).body.credits).toBe(30);
    expect((await call("POST", `/hub/fixes/${f.body.id}/decide`, asha, { accept: false })).status).toBe(409);
    expect((await call<HubFix[]>("GET", `/hub/tools/${listed.toolId}/fixes`)).body).toHaveLength(1);
  });

  test("requests: fulfilled (and paid) when a tool published for it passes its check", async () => {
    const req = (await call<HubRequest>("POST", "/hub/requests", ravi, { siteUrl: base, title: "Scholarship apply tool", detail: "" })).body;
    expect(req).toMatchObject({ status: "open", reward: 25 });
    const same = await draft(" (same task again)");
    const dup = await call<{ error: string }>("POST", "/hub/tools", asha, { draftToolId: same.id, summary: "Same task twice", exampleInputs: EXAMPLE });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toMatch(/propose this draft as a fix/);
    const d = await draft(" (for request)", "apply_for_scholarship");
    await call("POST", "/hub/tools", asha, { draftToolId: d.id, summary: "For the request", exampleInputs: EXAMPLE, requestId: req.id });
    expect((await call<HubHealth>("POST", `/hub/tools/${d.id}/check`, asha)).body.status).toBe("passing");
    const after = (await call<HubRequest[]>("GET", "/hub/requests")).body.find((r) => r.id === req.id);
    expect(after).toMatchObject({ status: "fulfilled", fulfilledBy: d.id });
    expect((await call<HubMe>("GET", "/hub/me", asha)).body.credits).toBe(156 + 50 + 25);
  }, 120_000);

  test("missing example inputs give needs_input, not a failure", async () => {
    const d = await draft(" (no examples)");
    await call("POST", "/hub/tools", ravi, { draftToolId: d.id, summary: "No examples" });
    expect((await call<HubHealth>("POST", `/hub/tools/${d.id}/check`, ravi)).body).toMatchObject({ status: "needs_input", detail: expect.stringMatching(/required/) });
  });

  test("browse: search and sort; leaderboard by credits", async () => {
    const all = (await call<HubListingView[]>("GET", "/hub/tools?sort=stars", ravi)).body;
    expect(all[0]!.toolId).toBe(listed.toolId);
    expect(all[0]!.starredByMe).toBe(true);
    expect((await call<HubListingView[]>("GET", "/hub/tools?q=for%20the%20request")).body).toHaveLength(1);
    expect((await call<HubListingView[]>("GET", "/hub/tools?author=ravi")).body.every((v) => v.author === "ravi")).toBe(true);
    const board = (await call<HubLeader[]>("GET", "/hub/leaderboard")).body;
    expect(board.map((r) => r.login)).toEqual(["asha", "ravi"]);
    expect(board[0]).toMatchObject({ credits: 231, tools: 2, stars: 1 });
  });

  test("rotating the MCP key retires the old personal URL", async () => {
    const old = (await call<HubMe>("GET", "/hub/me", ravi)).body.mcpKey;
    const { mcpKey } = (await call<{ mcpKey: string }>("POST", "/hub/me/mcp-key", ravi)).body;
    expect(mcpKey).not.toBe(old);
    expect((await call("GET", `/hub/mcp/${old}`)).status).toBe(404);
  });
});

describe("GitHub sign-in", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GITHUB_CLIENT_ID;
    delete process.env.GITHUB_CLIENT_SECRET;
    delete process.env.HUB_MAINTAINERS;
  });

  test("OAuth round trip → one-time ticket → session; local sign-in turns off; maintainers come from HUB_MAINTAINERS", async () => {
    Object.assign(process.env, { GITHUB_CLIENT_ID: "cid", GITHUB_CLIENT_SECRET: "secret", HUB_MAINTAINERS: "someone-else" });
    expect((await call("GET", "/hub/auth/config")).body).toEqual({ github: true, dev: false });
    expect((await call("POST", "/hub/auth/dev", undefined, { login: "x" })).status).toBe(403);

    const start = await call("GET", "/hub/auth/github");
    expect(start.status).toBe(302);
    const state = new URL(String(start.headers.location)).searchParams.get("state")!;
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("https://github.com/login/oauth/access_token")) return new Response(JSON.stringify({ access_token: "gh-token" }));
      if (u === "https://api.github.com/user") return new Response(JSON.stringify({ id: 42, login: "meera-gh", name: "Meera", avatar_url: "https://avatars.example/42" }));
      return realFetch(url, init);
    });
    const cb = await call("GET", `/hub/auth/github/callback?code=abc&state=${state}`);
    expect(cb.status).toBe(302);
    const ticket = new URL(String(cb.headers.location)).searchParams.get("ticket")!;
    const session = (await call<HubSession>("POST", "/hub/auth/exchange", undefined, { ticket })).body;
    expect(session.user).toMatchObject({ login: "meera-gh", avatarUrl: "https://avatars.example/42" });
    expect((await call("POST", "/hub/auth/exchange", undefined, { ticket })).status).toBe(400);
    expect((await call("GET", `/hub/auth/github/callback?code=abc&state=${state}`)).status).toBe(400);
    expect((await call<HubMe>("GET", "/hub/me", session.token)).body.maintainer).toBe(false);
    expect((await call("POST", `/hub/tools/${listed.toolId}/verify`, session.token)).status).toBe(403);
    await call("POST", "/hub/auth/logout", session.token);
    expect((await call("GET", "/hub/me", session.token)).status).toBe(401);
  });
});

test("sites are untouched by the Hub", async () => {
  expect((await call<Site[]>("GET", "/sites")).body.map((s) => s.slug)).toContain("scholarship");
});
