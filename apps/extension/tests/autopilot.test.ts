import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ToolSchema, type Tool } from "@mcpify/contracts";
import { ON_DEVICE_NOTE, conflictsFor, radarViewModel } from "../src/radar-view.js";
import { loadAllTools } from "../src/tools-source.js";
import { OpenVault, migrateV1, type StoredVault } from "../src/vault.js";

function memoryStore() {
  let v: StoredVault | undefined;
  return { get: async () => v, set: async (x: StoredVault) => { v = x; }, remove: async () => { v = undefined; }, peek: () => v };
}

/** A vault exactly as v1 wrote it (same PBKDF2 + AES-GCM), holding concept → value. */
async function v1Vault(pin: string, details: Record<string, string>): Promise<StoredVault> {
  const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 210_000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(details))));
  return { v: 1, salt: b64(salt), iv: b64(iv), data: b64(data) };
}

describe("vault v2 (provenance)", () => {
  test("a v1 vault migrates on unlock: same details, each value from a run, saved back as v2", async () => {
    const store = memoryStore();
    await store.set(await v1Vault("2468", { name: "Ravi Demo", annual_income: "180000" }));
    const open = await OpenVault.unlock(store, "2468");
    expect(open.details).toEqual({ name: "Ravi Demo", annual_income: "180000" });
    expect(open.history.name).toEqual([{ value: "Ravi Demo", source: "run", at: expect.any(String) }]);
    expect(store.peek()!.v).toBe(2);
    expect(JSON.stringify(store.peek())).not.toContain("Ravi");
    expect((await OpenVault.unlock(store, "2468")).details).toEqual({ name: "Ravi Demo", annual_income: "180000" });
  });

  test("merge keeps history (newest wins, no repeats); resolve keeps the picked value as typed", async () => {
    const store = memoryStore();
    const open = await OpenVault.create(store, "1357");
    await open.merge({ name: "R. Imran" }, "run", "check_dues");
    await open.merge({ name: "R. Imran" }, "run", "check_dues");
    await open.merge({ name: "Imran Rao" });
    expect(open.details.name).toBe("Imran Rao");
    expect(open.history.name!.map((p) => [p.value, p.source, p.sourceRef])).toEqual([["R. Imran", "run", "check_dues"], ["Imran Rao", "run", undefined]]);
    expect(conflictsFor(open.history, ["name"]).map((c) => c.kind)).toEqual(["name_variant"]);
    expect(conflictsFor(open.history, ["email"])).toEqual([]); // not used by this form

    await open.resolve("name", "R. Imran");
    expect(open.details.name).toBe("R. Imran");
    expect(open.history.name!.at(-1)).toMatchObject({ value: "R. Imran", source: "typed" });
    expect(conflictsFor(open.history, ["name"])).toEqual([]);
    expect((await OpenVault.unlock(store, "1357")).details.name).toBe("R. Imran");
  });

  test("migrateV1 is a plain mapping", () => {
    expect(migrateV1({ email: "a@example.com" }, new Date("2026-12-01T00:00:00Z"))).toEqual({ email: [{ value: "a@example.com", source: "run", at: "2026-12-01T00:00:00.000Z" }] });
  });
});

describe("on-device radar view model", () => {
  const FIX = new URL("../../../fixtures/", import.meta.url);
  const tools: Tool[] = readdirSync(new URL("tools/", FIX)).filter((f) => f.endsWith(".json")).map((f) => ToolSchema.parse(JSON.parse(readFileSync(new URL(`tools/${f}`, FIX), "utf8"))));
  const ravi = (JSON.parse(readFileSync(new URL("personas.json", FIX), "utf8")) as { personas: Record<string, { details: Record<string, string> }> }).personas.ravi!.details;

  test("Ravi: ₹15,600 unclaimed, two eligible cards that can be filled, the on-device note", () => {
    const vm = radarViewModel(ravi, tools, new Date("2026-12-01T10:00:00Z"));
    expect(vm.note).toBe(ON_DEVICE_NOTE);
    expect(vm.total).toBe("₹15,600");
    expect(vm.lanes.map((l) => l.title)).toEqual(["Eligible"]);
    expect(vm.lanes[0]!.cards.map((c) => [c.title, c.amount, c.canFill, c.demoData])).toEqual([
      ["Apply for State Scholarship", "₹12,000 a year", true, true],
      ["Renew student bus pass", "₹3,600 a year", true, true],
    ]);
    expect(vm.lanes[0]!.cards[0]!.window).toBe("31 days left to apply");
  });

  test("Asha: the scholarship is almost, with the gap", () => {
    const vm = radarViewModel({ ...ravi, annual_income: "270000" }, tools, new Date("2026-12-01T10:00:00Z"));
    expect(vm.lanes.find((l) => l.title === "Almost")!.cards[0]).toMatchObject({ title: "Apply for State Scholarship", gap: "₹20,000 over the income limit", canFill: false });
  });

  test("offline, the bundled tools include every golden tool (so the Radar works without the API)", async () => {
    const offline = await loadAllTools("http://127.0.0.1:9", (() => Promise.reject(new Error("down"))) as unknown as typeof fetch);
    expect(offline.map((t) => t.name).sort()).toEqual(["apply_scholarship", "check_application_status", "check_dues", "pay_semester_fee", "renew_bus_pass"]);
  });
});
