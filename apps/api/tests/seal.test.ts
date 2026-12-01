/** Human Seal over HTTP (needs Postgres, like the other API tests): /continue is refused, /runs/:id/seal submits. */
import { mkdtempSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Receipt, Run } from "@mcpify/contracts";
import { createScholarshipPortal } from "@mcpify/portals";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { createApi, type Api } from "../src/app.js";
import { dropDatabase, recreateDatabase } from "../src/db/client.js";
import { loadFixtures } from "../src/seed.js";
import { GOLDEN_APPLY } from "./helpers.js";
import { SoftAuthenticator } from "./soft-authenticator.js";

const DB = "mcpify_test_api_seal";
const TOKEN = { "x-lab-token": "changeme", "content-type": "application/json" };
let portal: Server, base: string, api: Api, dbUrl: string;
const key = new SoftAuthenticator();

beforeAll(async () => {
  process.env.LLM_DISABLED = "1";
  portal = createScholarshipPortal().listen(0);
  const a = portal.address();
  base = `http://localhost:${typeof a === "object" && a ? a.port : 0}`;
  const dir = mkdtempSync(join(tmpdir(), "mcpify-seal-api-"));
  api = await createApi({
    databaseUrl: (dbUrl = await recreateDatabase(DB)), headless: true, selfRepair: false,
    blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")),
    fixtures: () => loadFixtures((raw) => raw.replaceAll("http://localhost:5101", base)),
    seal: { enabled: true, fallback: "none", password: true, rpId: "localhost", origin: "http://localhost:3000", dashboardUrl: "http://localhost:3000" },
  });
}, 60_000);
afterAll(async () => { await api?.close(); await dropDatabase(DB); portal?.close(); });
beforeEach(async () => { await fetch(`${base}/__lab/reset`, { method: "POST", headers: TOKEN }); });

const post = (url: string, payload: unknown = {}) => api.app.inject({ method: "POST", url, payload: payload as object });
const get = (url: string) => api.app.inject({ method: "GET", url });
const lab = async <T,>(path: string) => (await (await fetch(`${base}/__lab/${path}`, { headers: TOKEN })).json()) as T;
const inputs = (income: number) => ({
  applicant_name: "Ravi Demo", date_of_birth: "2007-06-14", gender: "Male", mobile: "9876543210", email: "ravi.demo@example.com",
  course: "B.E", year_of_study: "1st Year", institution_name: "Demo Government College", annual_income: income, category: "OBC", declaration: true,
});
const start = async (income = 180000) => (await post("/runs", { toolId: GOLDEN_APPLY, inputs: inputs(income), mode: "owner", dryRun: false })).json() as Run;
const sealOf = async (run: Run) => key.authenticate((await get(`/runs/${run.id}/seal/options`)).json());

test("register a passkey: status counts it", async () => {
  expect((await get("/seal/status")).json()).toEqual({ enabled: true, registered: 0, fallback: "none", passwordEnabled: true, passwordSet: false });
  const options = (await post("/seal/register/options", { user: "demo" })).json();
  expect((await post("/seal/register/verify", key.register(options))).json()).toEqual({ ok: true, credentialId: key.id });
  expect((await get("/seal/status")).json()).toMatchObject({ registered: 1 });
});

test("the agent's approve=true is refused with a sealUrl; nothing is sent", async () => {
  const run = await start();
  expect(run).toMatchObject({ status: "awaiting_confirmation", need: { seal: "human" } });
  const r = (await post(`/runs/${run.id}/continue`, { approve: true })).json() as Run & { sealUrl?: string };
  expect(r.status).toBe("awaiting_confirmation");
  expect(r.sealUrl).toBe(`http://localhost:3000/seal/${run.id}`);
  const state = await lab<{ applications: unknown[] }>("state");
  expect(state.applications).toHaveLength(0);
  const audit = (await get("/audit?limit=20")).json() as { action: string }[];
  expect(audit.map((e) => e.action)).toContain("seal.required");
  await post(`/runs/${run.id}/cancel`);
}, 120_000);

test("a passkey seal submits; the receipt carries the passkey id", async () => {
  let run = await start();
  run = (await post(`/runs/${run.id}/seal`, await sealOf(run))).json() as Run;
  expect(run).toMatchObject({ status: "awaiting_user_input", need: { param: "otp" } });
  run = (await post(`/runs/${run.id}/continue`, { value: (await lab<{ otp: string }>("otp?session=latest")).otp })).json() as Run;
  run = (await post(`/runs/${run.id}/continue`, { value: (await lab<{ captcha: string }>("captcha?session=latest")).captcha })).json() as Run;
  expect(run).toMatchObject({ status: "awaiting_confirmation", need: { stepId: "submit_application" } });
  run = (await post(`/runs/${run.id}/seal`, await sealOf(run))).json() as Run;
  expect(run.status).toBe("succeeded");
  const receipt = (await get(`/receipts/${run.receiptId}`)).json() as Receipt;
  expect(receipt.sealCredentialId).toBe(key.id);
  expect((await post("/receipts/verify", receipt)).json()).toEqual({ valid: true });
}, 120_000);

test("an assertion over a different preview (different income) is rejected", async () => {
  const a = await start(180000);
  const b = await start(190000);
  const assertionForA = await sealOf(a);
  const r = await post(`/runs/${b.id}/seal`, assertionForA);
  expect(r.statusCode).toBe(403);
  expect(((await get(`/runs/${b.id}`)).json() as Run).status).toBe("awaiting_confirmation");
  await post(`/runs/${a.id}/cancel`);
  await post(`/runs/${b.id}/cancel`);
}, 120_000);

// ── Seal password (§21): an alternative to the passkey, bound to the same run + digest ──
const PASSWORD = "correct horse battery";
const digestOf = (run: Run) => (run.need?.kind === "confirmation" ? run.need.digest! : "");
const withPassword = (run: Run, password = PASSWORD, digest = digestOf(run)) => post(`/runs/${run.id}/seal/password`, { password, digest });

test("set a seal password: only a hash is kept, never returned; changing it needs the current one", async () => {
  expect((await post("/seal/password", { password: "short" })).statusCode).toBe(400);
  const set = await post("/seal/password", { password: PASSWORD });
  expect(set.json()).toEqual({ ok: true });
  const status = await get("/seal/status");
  expect(status.json()).toMatchObject({ passwordEnabled: true, passwordSet: true });
  expect(status.body).not.toContain(PASSWORD);
  expect(status.body).not.toContain("scrypt");
  expect((await post("/seal/password", { password: "another password" })).statusCode).toBe(403);
  expect((await post("/seal/password", { password: PASSWORD, currentPassword: PASSWORD })).json()).toEqual({ ok: true });
  const pg = postgres(dbUrl, { max: 1 });
  const [row] = await pg<{ hash: string }[]>`select hash from seal_passwords`;
  await pg.end();
  const hash = row?.hash;
  expect(hash).toMatch(/^scrypt\$/);
  expect(hash).not.toContain(PASSWORD);
});

test("the right password submits the sealed run; the receipt names the seal password", async () => {
  let run = await start();
  run = (await withPassword(run)).json() as Run;
  expect(run).toMatchObject({ status: "awaiting_user_input", need: { param: "otp" } });
  run = (await post(`/runs/${run.id}/continue`, { value: (await lab<{ otp: string }>("otp?session=latest")).otp })).json() as Run;
  run = (await post(`/runs/${run.id}/continue`, { value: (await lab<{ captcha: string }>("captcha?session=latest")).captcha })).json() as Run;
  expect(run).toMatchObject({ status: "awaiting_confirmation", need: { stepId: "submit_application" } });
  run = (await withPassword(run)).json() as Run;
  expect(run.status).toBe("succeeded");
  const receipt = (await get(`/receipts/${run.receiptId}`)).json() as Receipt;
  expect(receipt.sealCredentialId).toBe("seal-password");
  expect(JSON.stringify(receipt)).not.toContain(PASSWORD);
  const audit = (await get("/audit?limit=50")).json() as { action: string; detail?: string }[];
  expect(audit.some((e) => e.action === "seal.approved" && e.detail === "seal password (not a passkey)")).toBe(true);
  expect(JSON.stringify(audit)).not.toContain(PASSWORD);
}, 120_000);

test("a wrong password, another run's digest, or an agent passing a password to /continue never submits", async () => {
  const a = await start(180000);
  const b = await start(190000);
  const wrong = await withPassword(b, "not the password");
  expect(wrong.statusCode).toBe(403);
  expect(wrong.json()).toMatchObject({ error: "wrong seal password" });
  expect((await withPassword(b, PASSWORD, digestOf(a))).statusCode).toBe(403);
  expect((await post(`/runs/${b.id}/continue`, { approve: true, password: PASSWORD })).json()).toMatchObject({ status: "awaiting_confirmation" });
  expect(((await get(`/runs/${b.id}`)).json() as Run).status).toBe("awaiting_confirmation");
  expect((await lab<{ applications: unknown[] }>("state")).applications).toHaveLength(0);
  await post(`/runs/${a.id}/cancel`);
  await post(`/runs/${b.id}/cancel`);
}, 120_000);

test("5 wrong passwords on a run → 429, and the run is still waiting", async () => {
  const run = await start();
  for (let i = 0; i < 4; i++) expect((await withPassword(run, `wrong ${i} attempt`)).statusCode).toBe(403);
  expect((await withPassword(run, "wrong 4 attempt")).statusCode).toBe(403);
  expect((await withPassword(run)).statusCode).toBe(429);
  expect(((await get(`/runs/${run.id}`)).json() as Run).status).toBe("awaiting_confirmation");
  await post(`/runs/${run.id}/cancel`);
}, 120_000);
