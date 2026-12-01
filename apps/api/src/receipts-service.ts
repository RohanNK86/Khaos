import type { Receipt, Run, Tool } from "@mcpify/contracts";
import { GENESIS, issueReceipt, receiptHash, type Signer } from "@mcpify/storage";
import { HttpError } from "./http.js";
import type { Store } from "./store.js";

/** True when the run succeeded and actually executed at least one commit step. */
export function executedCommit(run: Run, tool: Tool): boolean {
  const commits = new Set(tool.steps.filter((s) => s.risk === "commit").map((s) => s.id));
  return run.status === "succeeded" && run.trace.some((t) => t.status === "passed" && commits.has(t.stepId));
}

/** Receipts are issued one at a time so each one chains to the one before it (no forks). */
let issuing: Promise<unknown> = Promise.resolve();

/** Issue (or return the existing) signed receipt for a run, chained to the latest receipt (§19). */
export function issueForRun(
  store: Store, signer: Signer, run: Run, tool: Tool, inputs: Record<string, unknown>, extra: { sealCredentialId?: string } = {},
): Promise<Receipt> {
  const next = issuing.then(() => issueNow(store, signer, run, tool, inputs, extra));
  issuing = next.catch(() => undefined);
  return next;
}

async function issueNow(
  store: Store, signer: Signer, run: Run, tool: Tool, inputs: Record<string, unknown>, extra: { sealCredentialId?: string } = {},
): Promise<Receipt> {
  const existing = await store.receiptOfRun(run.id);
  if (existing) return existing;
  if (!executedCommit(run, tool)) throw new HttpError(409, "receipts are only issued for succeeded runs that sent something (a commit step)");
  const site = await store.getSite(tool.siteId);
  const latest = await store.latestReceipt();
  const receipt = await issueReceipt(signer, tool, run, inputs, site?.origin ?? "", { ...extra, prevHash: latest ? receiptHash(latest) : GENESIS });
  await store.saveReceipt(receipt);
  await store.audit({ siteId: tool.siteId, toolId: tool.id, runId: run.id, actor: "system", action: "receipt.issued", detail: receipt.id });
  return receipt;
}
