/** Life-event cascade on the three demo portals with a real browser and no database (A6). */
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { CascadeSchema, SiteSchema, ToolSchema, type Run, type Site, type Tool } from "@mcpify/contracts";
import { parsePersonas, radar } from "@mcpify/autopilot";
import { createBusPassPortal, createFeesPortal, createScholarshipPortal } from "@mcpify/portals";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { CascadeManager } from "../src/cascades.js";
import { RunManager } from "../src/runs/run-manager.js";
import { MemoryStore } from "./memory-store.js";

const FIX = new URL("../../../fixtures/", import.meta.url);
const ORIGINS = ["http://localhost:5101", "http://localhost:5102", "http://localhost:5103"];
let servers: Server[] = [];
let runs: RunManager, cascades: CascadeManager, tools: Tool[];
const ravi = parsePersonas(JSON.parse(readFileSync(new URL("personas.json", FIX), "utf8"))).find((p) => p.id === "ravi")!.details;

beforeAll(() => {
  servers = [createScholarshipPortal(), createFeesPortal(), createBusPassPortal()].map((app) => app.listen(0));
  const bases = servers.map((s) => { const a = s.address(); return `http://localhost:${typeof a === "object" && a ? a.port : 0}`; });
  const retarget = (raw: string) => ORIGINS.reduce((r, o, i) => r.replaceAll(o, bases[i]!), raw);
  const read = (f: string) => JSON.parse(retarget(readFileSync(new URL(f, FIX), "utf8"))) as unknown;
  tools = readdirSync(new URL("tools/", FIX)).filter((f) => f.endsWith(".json")).map((f) => ToolSchema.parse(read(`tools/${f}`)));
  const sites = (read("sites.json") as Site[]).map((s) => SiteSchema.parse(s));
  const store = new MemoryStore(sites, tools);
  const dir = mkdtempSync(join(tmpdir(), "mcpify-cascade-"));
  runs = new RunManager({ store: store.asStore(), blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")), headless: true, humanSeal: true });
  cascades = new CascadeManager({ store: store.asStore(), runs, cascades: [CascadeSchema.parse(read("cascades/class12_passed.json"))] });
});
afterAll(async () => { await runs?.close(); for (const s of servers) s.close(); });

const HUMAN: Record<string, string> = { password: "demo@123", card_number: "4111 1111 1111 1111", card_expiry: "12/30", card_cvv: "123" };

test("Ravi: 'I just passed my 12th' in dry run fills all three portals in order, asking only for per-form details", async () => {
  const m = cascades.match("I just passed my 12th");
  expect(m.cascade?.id).toBe("class12_passed");

  let c = await cascades.start("class12_passed", ravi, true);
  // step 1 (scholarship) filled from Ravi's details and stopped before sending; step 2 needs the name on the card
  expect(c).toMatchObject({ status: "awaiting_input", current: 1, missing: ["name_on_card"] });
  expect(runs.get(c.runIds[0]!)?.status).toBe("dry_run_complete");

  c = await cascades.continueWith(c.id, { name_on_card: "Ravi Demo" });
  // the fee portal asks the person for the password and card (human-only values), then stops before Pay
  while (c.status === "awaiting_input" && !c.missing) {
    const run = runs.get(c.runIds.at(-1)!)!;
    const need = run.need;
    expect(need?.kind).toBe("user_input");
    await runs.continue(run.id, { value: HUMAN[need?.kind === "user_input" ? need.param : ""]! });
    c = await cascades.settled(c.id);
  }
  expect(runs.get(c.runIds[1]!)?.status).toBe("dry_run_complete");
  expect(c).toMatchObject({ status: "awaiting_input", current: 2, missing: ["route", "key:from_date", "key:to_date"] });

  c = await cascades.continueWith(c.id, { route: "Route 12: Railway Station - Demo Government College", "key:from_date": "2026-12-01", "key:to_date": "2027-05-31" });
  expect(c.status).toBe("succeeded");
  const all = cascades.get(c.id).runs;
  expect(all.map((r: Run) => [r.toolId, r.status])).toEqual([
    ["5c1a0b6e-0000-4000-8000-000000000001", "dry_run_complete"],
    ["5c1a0b6e-0000-4000-8000-000000000004", "dry_run_complete"],
    ["5c1a0b6e-0000-4000-8000-000000000005", "dry_run_complete"],
  ]);
  // details carried forward: the bus pass form got the date of birth given to the scholarship form
  expect(all[0]!.inputsRedacted.date_of_birth).toBe(ravi.date_of_birth);
  expect(all[2]!.inputsRedacted).toMatchObject({ date_of_birth: ravi.date_of_birth, pass_number: ravi.pass_number });
}, 240_000);

test("with the Human Seal on and no dry run, the cascade stops at awaiting_seal on step 1", async () => {
  const c = await cascades.start("class12_passed", ravi, false);
  expect(c).toMatchObject({ status: "awaiting_seal", current: 0 });
  const run = runs.get(c.runIds[0]!)!;
  expect(run.need).toMatchObject({ kind: "confirmation", seal: "human" });
  await runs.cancel(run.id);
  expect((await cascades.settled(c.id)).status).toBe("cancelled");
}, 120_000);

test("radar over the approved tools: Ravi has ₹15,600 unclaimed (demo data)", () => {
  expect(radar(ravi, tools.filter((t) => t.status === "approved"), new Date("2026-12-01T10:00:00Z")).unclaimedInr).toBe(15600);
});
