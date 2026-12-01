import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ReceiptSchema } from "@mcpify/contracts";
import { verifyChain, verifyReceipt } from "@mcpify/storage";
import type { Ctx } from "../context.js";
import { IdParams, Limit, found, notFound, parse } from "../http.js";
import { issueForRun } from "../receipts-service.js";

/** Signed receipts (01-CONTRACTS §9). */
export function receiptRoutes(app: FastifyInstance, { store, signer, runs }: Ctx): void {
  app.post("/receipts/issue", async (req) => {
    const { runId } = parse(z.object({ runId: z.string().min(1) }), req.body);
    const run = runs.get(runId) ?? (await store.getRun(runId));
    if (!run) throw notFound(`run ${runId}`);
    const tool = await store.toolVersion(run.toolId, run.toolVersion);
    if (!tool) throw notFound(`tool ${run.toolId} v${run.toolVersion}`);
    return issueForRun(store, signer, run, tool, runs.inputsOf(runId) ?? run.inputsRedacted);
  });

  /** §21: walk the whole chain; with ?receiptId= also say where that receipt sits in it (1 = oldest). */
  app.get("/receipts/chain/verify", async (req) => {
    const { receiptId } = parse(z.object({ receiptId: z.string().optional() }), req.query, "query");
    const all = await store.receiptsOldestFirst();
    const check = await verifyChain(signer, all);
    const chained = all.filter((r) => r.prevHash !== undefined);
    const at = receiptId ? chained.findIndex((r) => r.id === receiptId) : -1;
    return { ...check, ...(at >= 0 ? { position: at + 1 } : {}) };
  });

  app.get("/receipts", async (req) => store.listReceipts(parse(z.object({ limit: Limit }), req.query, "query").limit));

  app.get("/receipts/:id", async (req) => {
    const { id } = parse(IdParams, req.params, "params");
    return found(await store.getReceipt(id), `receipt ${id}`);
  });

  app.post("/receipts/verify", async (req) => ({ valid: await verifyReceipt(signer, parse(ReceiptSchema, req.body, "receipt")) }));
}
