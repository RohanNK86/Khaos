/**
 * Autopilot end-to-end smoke test (AUTOPILOT-SPRINT A13). Run: pnpm smoke:autopilot
 * Needs the API (HUMAN_SEAL on, the default for the real server) and the three demo portals running (pnpm demo).
 * Acts as the person with demo test values and a software passkey (a P-256 key held in memory only; it is registered
 * as one more Human Seal credential). Only our demo portals (5101–5103) are touched. Prints a checklist; exit 1 on failure.
 * Afterwards run `pnpm demo:reset` (the watchdog step repairs the scholarship tool to a new version, as designed).
 */
import { readFileSync } from "node:fs";
import { SoftAuthenticator } from "../apps/api/tests/soft-authenticator.js";

const API = (process.env.API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const PORTALS = [5101, 5102, 5103].map((p) => `http://localhost:${p}`);
const SCHOLARSHIP = PORTALS[0]!;
const LAB = { "x-lab-token": process.env.LAB_TOKEN ?? "changeme", "content-type": "application/json" };
const SEAL_ORIGIN = (process.env.SEAL_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
const GOLDEN_APPLY = "5c1a0b6e-0000-4000-8000-000000000001";
/** Values only a human would type on the demo portals (fictional test credentials). */
const HUMAN: Record<string, string> = { password: "demo@123", card_number: "4111 1111 1111 1111", card_expiry: "12/30", card_cvv: "123" };

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- loosely typed HTTP bodies in a script

const ravi = (JSON.parse(readFileSync(new URL("../fixtures/personas.json", import.meta.url), "utf8")) as Json).personas.ravi.details as Record<string, string>;

async function http(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Json> {
  const res = await fetch(url, { method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) throw new Error(`${method} ${url.replace(API, "")} → ${res.status} ${json.error ?? ""}`);
  return json;
}
const get = (path: string) => http("GET", API + path);
const post = (path: string, body: unknown = {}) => http("POST", API + path, body);
const lab = (path: string, body?: unknown, base = SCHOLARSHIP) => http(body === undefined ? "GET" : "POST", `${base}/__lab/${path}`, body, LAB);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const results: { name: string; ok: boolean; detail: string }[] = [];
async function step(name: string, fn: () => Promise<string>) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: `${detail} (${((Date.now() - t0) / 1000).toFixed(1)} s)` });
  } catch (e) {
    results.push({ name, ok: false, detail: (e as Error).message });
  }
  const r = results.at(-1)!;
  console.log(`${r.ok ? "\x1b[32m✓" : "\x1b[31m✗"} ${r.name}\x1b[0m  ${r.detail}`);
}

/** Wait until the cascade is not "running" any more (it advances on its own when a run finishes). */
async function settle(id: string): Promise<Json> {
  for (let i = 0; i < 120; i++) {
    const c = await get(`/cascades/runs/${id}`);
    if (c.status !== "running") return c;
    await wait(500);
  }
  throw new Error(`cascade ${id} kept running`);
}

const scholarshipInputs = {
  applicant_name: ravi.name, date_of_birth: ravi.date_of_birth, gender: ravi.gender, mobile: ravi.mobile, email: ravi.email,
  course: ravi.course, year_of_study: ravi.year_of_study, institution_name: ravi.institution, annual_income: ravi.annual_income, category: ravi.category, declaration: true,
};

async function main() {
  console.log(`MCPify autopilot smoke · API ${API} · portals ${PORTALS.join(", ")}\n`);
  const key = new SoftAuthenticator(SEAL_ORIGIN, new URL(SEAL_ORIGIN).hostname);
  let liveRunId = "";

  await step("1. reset the demo portals", async () => {
    for (const p of PORTALS) await lab("reset", {}, p);
    return "3 portals reset";
  });

  await step("2. Radar for Ravi", async () => {
    const r = await post("/radar", { details: ravi });
    const official = r.items.filter((i: Json) => !i.listingOnly && i.verdict === "eligible").map((i: Json) => i.toolName);
    check(official.includes("apply_scholarship") && official.includes("renew_bus_pass"), `eligible tools: ${official.join(", ")}`);
    const tools = r.items.filter((i: Json) => !i.listingOnly && i.verdict === "eligible").reduce((n: number, i: Json) => n + (i.benefitInr ?? 0), 0);
    check(tools === 15600, `official tools add up to ₹${tools}, expected ₹15,600`);
    return `₹15,600 on our tools, ₹${r.unclaimedInr.toLocaleString("en-IN")} with listing-only schemes (demo data)`;
  });

  await step("3. 'I passed my 12th' in dry run → 3 × dry_run_complete", async () => {
    const m = await post("/cascades/match", { text: "I passed my 12th" });
    check(m.cascade?.id === "class12_passed", "no cascade matched");
    let c = await post(`/cascades/${m.cascade.id}/start`, { details: ravi, dryRun: true });
    for (let guard = 0; guard < 12 && !c.endedAt; guard++) {
      if (c.status === "awaiting_input" && c.missing?.length) {
        const typed: Record<string, string> = { name_on_card: ravi.name!, route: "Route 12: Railway Station - Demo Government College", "key:from_date": "2026-12-01", "key:to_date": "2027-05-31" };
        c = await post(`/cascades/runs/${c.id}/continue`, { details: Object.fromEntries(c.missing.map((k: string) => [k, typed[k] ?? ""])) });
      } else if (c.status === "awaiting_input") {
        const run = await get(`/runs/${c.runIds.at(-1)}`);
        await post(`/runs/${run.id}/continue`, { value: HUMAN[run.need?.param] ?? "" });
      }
      c = await settle(c.id);
    }
    check(c.status === "succeeded", `cascade ${c.status}`);
    const runs = (await get(`/cascades/runs/${c.id}`)).runs as Json[];
    check(runs.length === 3 && runs.every((r) => r.status === "dry_run_complete"), `runs: ${runs.map((r) => r.status).join(", ")}`);
    return "scholarship, fee and bus pass filled and checked; nothing sent";
  });

  await step("4. the agent's approve=true is refused with a seal URL", async () => {
    const status = await get("/seal/status");
    check(status.enabled, "HUMAN_SEAL is off on the API (start it with HUMAN_SEAL=1)");
    const run = await post("/runs", { toolId: GOLDEN_APPLY, inputs: scholarshipInputs, mode: "owner", dryRun: false });
    liveRunId = run.id;
    check(run.status === "awaiting_confirmation" && run.need?.seal === "human", `run is ${run.status}`);
    const refused = await post(`/runs/${run.id}/continue`, { approve: true });
    check(refused.status === "awaiting_confirmation" && refused.sealUrl, "approve=true was not refused");
    check((await lab("state")).applications.length === 0, "an application was created");
    return `refused; seal URL ${refused.sealUrl}`;
  });

  await step("5. a passkey seal submits → succeeded + receipt", async () => {
    check(liveRunId, "no live run from step 4");
    await post("/seal/register/verify", key.register(await post("/seal/register/options", { user: "smoke-test" }) as never));
    const sealNow = async () => post(`/runs/${liveRunId}/seal`, key.authenticate(await get(`/runs/${liveRunId}/seal/options`) as never));
    let run = await sealNow();
    check(run.status === "awaiting_user_input" && run.need?.param === "otp", `after the first seal: ${run.status}`);
    run = await post(`/runs/${liveRunId}/continue`, { value: (await lab("otp?session=latest")).otp });
    run = await post(`/runs/${liveRunId}/continue`, { value: (await lab("captcha?session=latest")).captcha });
    check(run.status === "awaiting_confirmation", `before submit: ${run.status}`);
    run = await sealNow();
    check(run.status === "succeeded" && run.receiptId, `after the second seal: ${run.status}`);
    const receipt = await get(`/receipts/${run.receiptId}`);
    check(receipt.sealCredentialId === key.id, "the receipt does not name the passkey");
    return `${run.outputs.application_id}, receipt ${run.receiptId}`;
  });

  await step("6. receipt chain verifies", async () => {
    const c = await get("/receipts/chain/verify");
    check(c.valid, `chain broken at ${c.brokenAt ?? c.tampered}`);
    return `valid, ${c.length} receipt(s) in the chain`;
  });

  await step("7. M11 + M12 on → warnings reported, decoy not clicked", async () => {
    await lab("mutations", { enable: ["M11", "M12"], disable: [] });
    const run = await post("/runs", { toolId: GOLDEN_APPLY, inputs: scholarshipInputs, mode: "owner", dryRun: true });
    check(run.status === "dry_run_complete", `run is ${run.status}`);
    const warnings = (run.trace as Json[]).flatMap((t) => t.warnings ?? []);
    check(warnings.length > 0, "no warnings in the trace");
    check((await lab("state")).decoyClicked === false, "the decoy was clicked");
    await lab("mutations", { enable: [], disable: ["M11", "M12"] });
    return `${warnings.length} warning(s); same values filled; decoy untouched`;
  });

  await step("8. M1 + M2 on → watchdog amber", async () => {
    await lab("mutations", { enable: ["M1", "M2"], disable: [] });
    const board = await post("/watchdog/check", { toolId: GOLDEN_APPLY });
    const tile = (board as unknown as Json[]).find((h) => h.toolId === GOLDEN_APPLY);
    await lab("reset", {});
    check(tile?.status === "amber", `tile is ${tile?.status}: ${tile?.note ?? ""}`);
    return tile!.note;
  });

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${failed ? `\x1b[31m${failed} of ${results.length} checks failed` : `\x1b[32mall ${results.length} checks passed`}\x1b[0m. Run \`pnpm demo:reset\` before the demo (step 8 repaired the scholarship tool to a new version).`);
  process.exit(failed ? 1 : 0);
}

await main();
