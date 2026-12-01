import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { AdoptResult, AuditEvent, HubListingView, HubMe, HubSession, SiteCatalog, Tool } from "@mcpify/contracts";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { createApi, type Api } from "../src/app.js";
import { dropDatabase, recreateDatabase } from "../src/db/client.js";
import { loadFixtures } from "../src/seed.js";
import { GOLDEN_APPLY } from "./helpers.js";

process.env.LLM_DISABLED = "1";
const DB = "mcpify_test_api_hub_adopt";
const ORIGIN = "http://localhost:5101";
let api: Api;

beforeAll(async () => {
  for (const k of ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "HUB_MAINTAINERS"]) delete process.env[k];
  const dir = mkdtempSync(join(tmpdir(), "mcpify-adopt-"));
  api = await createApi({
    databaseUrl: await recreateDatabase(DB), headless: true, selfRepair: false, hubAutoCheck: false,
    blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")),
    fixtures: () => loadFixtures(),
  });
}, 60_000);
afterAll(async () => {
  await api?.close();
  await dropDatabase(DB);
});

const call = async <T>(method: "GET" | "POST", url: string, token?: string, payload?: unknown) => {
  const r = await api.app.inject({ method, url, ...(payload !== undefined ? { payload: payload as object } : {}), headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.statusCode, body: (r.body ? r.json() : undefined) as T };
};
const login = async (name: string) => (await call<HubSession>("POST", "/hub/auth/dev", undefined, { login: name })).body.token;

/** A community tool: a copy of the golden apply tool under another task name, published by `token`. */
async function publish(token: string, name: string): Promise<HubListingView> {
  const { body: golden } = await call<Tool>("GET", `/tools/${GOLDEN_APPLY}`);
  const { id: _i, createdAt: _c, updatedAt: _u, version: _v, status: _s, createdFrom: _f, ...body } = golden;
  const draft = (await call<Tool>("POST", "/tools", undefined, { ...body, name })).body;
  return (await call<HubListingView>("POST", "/hub/tools", token, { draftToolId: draft.id, summary: `Community ${name}` })).body;
}

let asha: string, owner: string, listed: HubListingView, adopted: Tool;

describe("adopt a Hub tool (POST /hub/tools/:id/adopt)", () => {
  beforeAll(async () => {
    asha = await login("asha");
    owner = await login("owner");
    listed = await publish(asha, "apply_scholarship_quick");
  });

  test("needs a session and the tool's own site", async () => {
    expect((await call("POST", `/hub/tools/${listed.toolId}/adopt`, undefined, { siteId: "site-scholarship" })).status).toBe(401);
    const wrong = await call<{ error: string }>("POST", `/hub/tools/${listed.toolId}/adopt`, owner, { siteId: "site-fees" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toMatch(/another website/);
    expect((await call("POST", `/hub/tools/${listed.toolId}/adopt`, owner, {})).status).toBe(400);
  });

  test("creates an official approved copy with a new id; it joins the manifest and the official list", async () => {
    const r = await call<AdoptResult>("POST", `/hub/tools/${listed.toolId}/adopt`, owner, { siteId: "site-scholarship" });
    expect(r.status).toBe(200);
    adopted = r.body.tool;
    expect(adopted.id).not.toBe(listed.toolId);
    expect(adopted).toMatchObject({ status: "approved", version: 1, name: "apply_scholarship_quick", siteId: "site-scholarship", createdFrom: `hub:${listed.toolId}` });
    expect(adopted.steps).toEqual(listed.tool.steps);
    expect(adopted.inputSchema).toEqual(listed.tool.inputSchema);
    expect(r.body.listing.adoptedAs).toBe(adopted.id);

    const manifest = (await call<{ tools: Tool[] }>("GET", `/sites/manifest?origin=${ORIGIN}`)).body.tools.map((t) => t.id);
    expect(manifest).toContain(adopted.id);
    expect(manifest).not.toContain(listed.toolId);
    const official = (await call<Tool[]>("GET", "/tools?status=approved&scope=official")).body.map((t) => t.id);
    expect(official).toContain(adopted.id);
    // the community listing stays as it is
    expect((await call<HubListingView>("GET", `/hub/tools/${listed.toolId}`)).body).toMatchObject({ verified: false, adoptedAs: adopted.id });
    const audit = (await call<AuditEvent[]>("GET", "/audit?siteId=site-scholarship")).body;
    expect(audit.some((e) => e.action === "hub.adopted" && e.toolId === adopted.id)).toBe(true);
  });

  test("duplicates are refused; the author is paid once", async () => {
    const again = await call<{ error: string }>("POST", `/hub/tools/${listed.toolId}/adopt`, owner, { siteId: "site-scholarship" });
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/already/);
    // same task name as an existing official tool (the golden apply_scholarship)
    const clash = await publish(owner, "apply_scholarship");
    const c = await call<{ error: string }>("POST", `/hub/tools/${clash.toolId}/adopt`, owner, { siteId: "site-scholarship" });
    expect(c.status).toBe(409);
    expect(c.body.error).toMatch(/already has an official tool named "apply_scholarship"/);
    const me = (await call<HubMe>("GET", "/hub/me", asha)).body;
    expect(me.credits).toBe(75);
    expect(me.ledger.filter((e) => /added to/.test(e.reason))).toHaveLength(1);
  });

  test("non-maintainers are refused", async () => {
    const other = await publish(asha, "apply_scholarship_other");
    Object.assign(process.env, { GITHUB_CLIENT_ID: "cid", GITHUB_CLIENT_SECRET: "secret", HUB_MAINTAINERS: "someone-else" });
    try {
      const r = await call<{ error: string }>("POST", `/hub/tools/${other.toolId}/adopt`, owner, { siteId: "site-scholarship" });
      expect(r.status).toBe(403);
    } finally {
      for (const k of ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "HUB_MAINTAINERS"]) delete process.env[k];
    }
  });
});

describe("per-website catalog (GET /sites/:id/catalog)", () => {
  test("official tools with their MCP names, plus the site's community tools", async () => {
    const r = await call<SiteCatalog>("GET", "/sites/site-scholarship/catalog");
    expect(r.status).toBe(200);
    expect(r.body.site.slug).toBe("scholarship");
    const names = r.body.official.map((o) => o.mcpName);
    expect(names).toContain("scholarship__apply_scholarship");
    expect(r.body.official.find((o) => o.tool.id === adopted.id)).toMatchObject({ mcpName: "scholarship__apply_scholarship_quick", adoptedFrom: listed.toolId });
    expect(r.body.official.some((o) => o.tool.id === listed.toolId)).toBe(false);
    expect(r.body.community.map((c) => c.toolId)).toContain(listed.toolId);
    expect(r.body.community.every((c) => c.site.id === "site-scholarship")).toBe(true);

    const fees = (await call<SiteCatalog>("GET", "/sites/site-fees/catalog")).body;
    expect(fees.community).toHaveLength(0);
    expect(fees.official.every((o) => o.tool.siteId === "site-fees")).toBe(true);
    expect((await call("GET", "/sites/nope/catalog")).status).toBe(404);
  });
});
