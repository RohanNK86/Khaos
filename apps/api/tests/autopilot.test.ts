/** Radar + cascades over HTTP (needs Postgres, like the other API tests). */
import { mkdtempSync, readFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { CascadeRun, Run } from "@mcpify/contracts";
import { parsePersonas } from "@mcpify/autopilot";
import { createBusPassPortal, createFeesPortal, createScholarshipPortal } from "@mcpify/portals";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { createApi, type Api } from "../src/app.js";
import { dropDatabase, recreateDatabase } from "../src/db/client.js";
import { loadFixtures } from "../src/seed.js";

const DB = "mcpify_test_api_autopilot";
const ORIGINS = ["http://localhost:5101", "http://localhost:5102", "http://localhost:5103"];
let servers: Server[] = [];
let api: Api;
const ravi = parsePersonas(JSON.parse(readFileSync(new URL("../../../fixtures/personas.json", import.meta.url), "utf8"))).find((p) => p.id === "ravi")!.details;

beforeAll(async () => {
  process.env.LLM_DISABLED = "1";
  servers = [createScholarshipPortal(), createFeesPortal(), createBusPassPortal()].map((a) => a.listen(0));
  const bases = servers.map((s) => { const a = s.address(); return `http://localhost:${typeof a === "object" && a ? a.port : 0}`; });
  const dir = mkdtempSync(join(tmpdir(), "mcpify-autopilot-api-"));
  api = await createApi({
    databaseUrl: await recreateDatabase(DB), headless: true, selfRepair: false,
    blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")),
    fixtures: () => loadFixtures((raw) => ORIGINS.reduce((r, o, i) => r.replaceAll(o, bases[i]!), raw)),
    seal: { enabled: true },
  });
}, 60_000);
afterAll(async () => { await api?.close(); await dropDatabase(DB); for (const s of servers) s.close(); });

const post = (url: string, payload: unknown = {}) => api.app.inject({ method: "POST", url, payload: payload as object });
const get = (url: string) => api.app.inject({ method: "GET", url });

test("POST /radar: Ravi has ₹15,600 unclaimed on our tools (+ listing-only schemes)", async () => {
  const r = (await post("/radar", { details: ravi })).json() as { unclaimedInr: number; items: { toolName: string; verdict: string; listingOnly?: boolean }[] };
  const official = r.items.filter((i) => !i.listingOnly && i.verdict === "eligible").map((i) => i.toolName);
  expect(official).toEqual(["apply_scholarship", "renew_bus_pass"]);
  expect(r.unclaimedInr).toBe(15600 + 25000); // + the listing-only laptop scheme (demo data)
  expect((await post("/radar", {})).statusCode).toBe(400);
});

test("cascade match + dry run: three runs reach dry_run_complete in order", async () => {
  const m = (await post("/cascades/match", { text: "I just passed my 12th" })).json() as { cascade?: { id: string } };
  expect(m.cascade?.id).toBe("class12_passed");
  let c = (await post("/cascades/class12_passed/start", { details: ravi, dryRun: true })).json() as CascadeRun;
  expect(c).toMatchObject({ status: "awaiting_input", missing: ["name_on_card"] });
  c = (await post(`/cascades/runs/${c.id}/continue`, { details: { name_on_card: "Ravi Demo" } })).json() as CascadeRun;
  const human: Record<string, string> = { password: "demo@123", card_number: "4111 1111 1111 1111", card_expiry: "12/30", card_cvv: "123" };
  for (let i = 0; i < 6 && c.status === "awaiting_input" && !c.missing; i++) {
    const run = (await get(`/runs/${c.runIds.at(-1)}`)).json() as Run;
    await post(`/runs/${run.id}/continue`, { value: human[run.need?.kind === "user_input" ? run.need.param : ""] });
    await new Promise((r) => setTimeout(r, 300));
    c = (await get(`/cascades/runs/${c.id}`)).json() as CascadeRun;
  }
  expect(c).toMatchObject({ current: 2, missing: ["route", "key:from_date", "key:to_date"] });
  c = (await post(`/cascades/runs/${c.id}/continue`, { details: { route: "Route 12: Railway Station - Demo Government College", "key:from_date": "2026-12-01", "key:to_date": "2027-05-31" } })).json() as CascadeRun;
  expect(c.status).toBe("succeeded");
  const all = ((await get(`/cascades/runs/${c.id}`)).json() as { runs: Run[] }).runs;
  expect(all.map((r) => r.status)).toEqual(["dry_run_complete", "dry_run_complete", "dry_run_complete"]);
  expect(all[2]!.inputsRedacted.date_of_birth).toBe(all[0]!.inputsRedacted.date_of_birth);
}, 240_000);

test("with the seal on and no dry run the cascade stops at awaiting_seal on step 1", async () => {
  const c = (await post("/cascades/class12_passed/start", { details: ravi, dryRun: false })).json() as CascadeRun;
  expect(c).toMatchObject({ status: "awaiting_seal", current: 0 });
  await post(`/runs/${c.runIds[0]}/cancel`);
}, 120_000);
