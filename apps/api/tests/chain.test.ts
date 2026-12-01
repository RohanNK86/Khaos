/** Receipt chain over HTTP (needs Postgres): editing a past receipt in the database breaks the chain. */
import { afterAll, beforeAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import type { Receipt, Run, Tool } from "@mcpify/contracts";
import { receipts } from "../src/db/schema.js";
import { GOLDEN_APPLY, setupApi } from "./helpers.js";

let api: Awaited<ReturnType<typeof setupApi>>;
beforeAll(async () => { api = await setupApi("mcpify_test_api_chain"); });
afterAll(async () => { await api?.teardown(); });

const post = (url: string, payload: unknown) => api.app.inject({ method: "POST", url, payload: payload as object });
const get = (url: string) => api.app.inject({ method: "GET", url });

async function committedRun(tool: Tool, n: number): Promise<Run> {
  const now = new Date(Date.now() + n).toISOString();
  const run: Run = {
    id: crypto.randomUUID(), toolId: tool.id, toolVersion: tool.version, mode: "user", dryRun: false, status: "succeeded",
    inputsRedacted: { applicant_name: "Ravi Demo" }, outputs: { application_id: `SSP-2026-00010${n}` },
    trace: tool.steps.map((s) => ({ stepId: s.id, status: "passed" as const, preResults: [], postResults: [], startedAt: now, durationMs: 1 })),
    startedAt: now, endedAt: now,
  };
  await post("/runs/report", run);
  return run;
}

test("three receipts chain; editing the middle one in the DB → brokenAt the third", async () => {
  const tool = (await get(`/tools/${GOLDEN_APPLY}`)).json() as Tool;
  const issued: Receipt[] = [];
  for (let i = 0; i < 3; i++) issued.push((await post("/receipts/issue", { runId: (await committedRun(tool, i)).id })).json() as Receipt);
  expect(issued[0]!.prevHash).toBe("genesis");
  expect(issued[1]!.prevHash).toMatch(/^[0-9a-f]{64}$/);
  expect((await get("/receipts/chain/verify")).json()).toEqual({ valid: true, length: 3 });
  expect((await get(`/receipts/chain/verify?receiptId=${issued[1]!.id}`)).json()).toMatchObject({ valid: true, position: 2 });

  const middle = issued[1]!;
  const edited: Receipt = { ...middle, outputs: { application_id: "SSP-2026-999999" } };
  await api.ctx.store.db.update(receipts).set({ json: edited }).where(eq(receipts.id, middle.id));
  expect((await get("/receipts/chain/verify")).json()).toEqual({ valid: false, length: 3, brokenAt: issued[2]!.id, tampered: middle.id });
});
