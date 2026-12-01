/** Portal Watchdog over HTTP (needs Postgres): M1+M2 → amber with a note; reset → green. */
import { mkdtempSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { PortalHealth } from "@mcpify/contracts";
import { createScholarshipPortal } from "@mcpify/portals";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { createApi, type Api } from "../src/app.js";
import { dropDatabase, recreateDatabase } from "../src/db/client.js";
import { setRepairHandler } from "../src/runs/repair-hook.js";
import { loadFixtures } from "../src/seed.js";
import { GOLDEN_APPLY } from "./helpers.js";

const DB = "mcpify_test_api_watchdog";
const TOKEN = { "x-lab-token": "changeme", "content-type": "application/json" };
let portal: Server, base: string, api: Api;

beforeAll(async () => {
  process.env.LLM_DISABLED = "1";
  portal = createScholarshipPortal().listen(0);
  const a = portal.address();
  base = `http://localhost:${typeof a === "object" && a ? a.port : 0}`;
  const dir = mkdtempSync(join(tmpdir(), "mcpify-watchdog-api-"));
  api = await createApi({
    databaseUrl: await recreateDatabase(DB), headless: true, selfRepair: true,
    blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")),
    fixtures: () => loadFixtures((raw) => raw.replaceAll("http://localhost:5101", base)),
  });
}, 60_000);
afterAll(async () => { setRepairHandler(null); await api?.close(); await dropDatabase(DB); portal?.close(); });

const check = async () => ((await api.app.inject({ method: "POST", url: "/watchdog/check", payload: { toolId: GOLDEN_APPLY } })).json() as PortalHealth[]).find((h) => h.toolId === GOLDEN_APPLY)!;

test("GET /watchdog lists every approved tool; M1+M2 → amber with a note; reset → green", async () => {
  const board = (await api.app.inject({ method: "GET", url: "/watchdog" })).json() as PortalHealth[];
  expect(board.find((h) => h.toolId === GOLDEN_APPLY)?.status).toBe("unknown");

  await fetch(`${base}/__lab/mutations`, { method: "POST", headers: TOKEN, body: JSON.stringify({ enable: ["M1", "M2"], disable: [] }) });
  const amber = await check();
  expect(amber.status).toBe("amber");
  expect(amber.note).toMatch(/income box was renamed/);

  await fetch(`${base}/__lab/reset`, { method: "POST", headers: TOKEN });
  expect((await check()).status).toBe("green");
}, 300_000);
