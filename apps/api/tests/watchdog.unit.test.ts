/** Portal Watchdog on the demo portals with real self-repair and no database (A11). */
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { SiteSchema, ToolSchema, type Site } from "@mcpify/contracts";
import { createBusPassPortal, createFeesPortal, createScholarshipPortal, createShopPortal } from "@mcpify/portals";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { setRepairHandler } from "../src/runs/repair-hook.js";
import { RunManager } from "../src/runs/run-manager.js";
import { createSelfRepairHandler } from "../src/runs/self-repair.js";
import { loadAutopilotFixtures } from "../src/seed.js";
import { Watchdog } from "../src/watchdog.js";
import { MemoryStore } from "./memory-store.js";

process.env.LLM_DISABLED = "1";
const FIX = new URL("../../../fixtures/", import.meta.url);
const ORIGINS = ["http://localhost:5101", "http://localhost:5102", "http://localhost:5103", "http://localhost:5104"];
const TOKEN = { "x-lab-token": "changeme", "content-type": "application/json" };
let servers: Server[] = [], bases: string[] = [];
let runs: RunManager, watchdog: Watchdog, store: MemoryStore;

beforeAll(() => {
  servers = [createScholarshipPortal(), createFeesPortal(), createBusPassPortal(), createShopPortal()].map((app) => app.listen(0));
  bases = servers.map((s) => { const a = s.address(); return `http://localhost:${typeof a === "object" && a ? a.port : 0}`; });
  const read = (f: string) => JSON.parse(ORIGINS.reduce((r, o, i) => r.replaceAll(o, bases[i]!), readFileSync(new URL(f, FIX), "utf8"))) as unknown;
  const tools = readdirSync(new URL("tools/", FIX)).filter((f) => f.endsWith(".json")).map((f) => ToolSchema.parse(read(`tools/${f}`)));
  store = new MemoryStore((read("sites.json") as Site[]).map((s) => SiteSchema.parse(s)), tools);
  const dir = mkdtempSync(join(tmpdir(), "mcpify-watchdog-"));
  const blobs = new FsBlobStore(join(dir, "blobs"));
  setRepairHandler(createSelfRepairHandler(store.asStore(), blobs));
  runs = new RunManager({ store: store.asStore(), blobs, signer: new LocalEd25519Signer(join(dir, "keys")), headless: true, humanSeal: false });
  watchdog = new Watchdog({ store: store.asStore(), runs, canaries: loadAutopilotFixtures().canaries });
});
afterAll(async () => { setRepairHandler(null); await runs?.close(); for (const s of servers) s.close(); });
beforeEach(async () => { await fetch(`${bases[0]}/__lab/reset`, { method: "POST", headers: TOKEN }); });

const mutate = (enable: string[]) => fetch(`${bases[0]}/__lab/mutations`, { method: "POST", headers: TOKEN, body: JSON.stringify({ enable, disable: [] }) });
const scholarship = (board: Awaited<ReturnType<Watchdog["list"]>>) => board.find((h) => h.toolName === "apply_scholarship")!;

test("before any check every tile is unknown; a clean check is green everywhere (nothing sent)", async () => {
  expect((await watchdog.list()).map((h) => h.status)).toEqual(Array(7).fill("unknown"));
  const board = await watchdog.check();
  expect(Object.fromEntries(board.map((h) => [h.toolName, h.status]))).toEqual({
    apply_scholarship: "green", check_application_status: "green", check_dues: "green", pay_semester_fee: "green", renew_bus_pass: "green",
    track_order: "green", return_item: "green",
  });
  expect(scholarship(board).note).toMatch(/^All \d+ steps passed in [\d.]+ s; nothing was sent\.$/);
  expect(board.find((h) => h.toolName === "check_dues")!.note).toMatch(/only a person can do/);
  const state = (await (await fetch(`${bases[0]}/__lab/state`, { headers: TOKEN })).json()) as { applications: unknown[] };
  expect(state.applications).toHaveLength(0);
}, 300_000);

test("M1+M2: the scholarship tile turns amber with a plain note; after a reset it is green again", async () => {
  await mutate(["M1", "M2"]);
  const [h] = (await watchdog.check(store.tools.find((t) => t.name === "apply_scholarship")!.id)).filter((x) => x.toolName === "apply_scholarship");
  expect(h!.status).toBe("amber");
  expect(h!.note).toMatch(/^The annual income box was renamed \(id txtIncome → txtFamIncome\); MCPify found it again by its label\. Repaired automatically/);
  expect(h!.repairId).toBeDefined();

  await fetch(`${bases[0]}/__lab/reset`, { method: "POST", headers: TOKEN });
  const again = scholarship(await watchdog.check(h!.toolId));
  expect(again.status).toBe("green");
}, 300_000);

test("M8 (new required field): red, needs a human", async () => {
  await mutate(["M8"]);
  const h = scholarship(await watchdog.check(store.tools.find((t) => t.name === "apply_scholarship")!.id));
  expect(h.status).toBe("red");
  expect(h.note).toMatch(/Needs a human/);
}, 300_000);
