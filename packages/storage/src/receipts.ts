import { createHash, randomUUID } from "node:crypto";
import { buildPreview, canonicalJson, type Receipt, type Run, type Tool } from "@mcpify/contracts";
import type { Signer } from "./signer.js";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const payload = (r: Omit<Receipt, "signature">) => Buffer.from(canonicalJson(r));

export interface ReceiptExtras {
  /** §19: the passkey that sealed the commit step. */
  sealCredentialId?: string;
  /** §19: receiptHash() of the previous receipt, or "genesis" for the first. Part of the signed payload. */
  prevHash?: string;
}

export const GENESIS = "genesis";

/** sha256 hex of a receipt's canonical JSON, signature included (what the next receipt's prevHash points at). */
export const receiptHash = (r: Receipt) => sha256(canonicalJson(r));

/** Issue a signed receipt for a succeeded run (01-CONTRACTS §9, §19). */
export async function issueReceipt(
  signer: Signer, tool: Tool, run: Run, inputs: Record<string, unknown>, siteOrigin: string, extra: ReceiptExtras = {},
): Promise<Receipt> {
  const unsigned: Omit<Receipt, "signature"> = {
    id: randomUUID(),
    runId: run.id,
    toolId: tool.id,
    toolVersion: tool.version,
    siteOrigin,
    summary: buildPreview(tool, inputs),
    outputs: run.outputs,
    traceHash: sha256(canonicalJson(run.trace)),
    issuedAt: new Date().toISOString(),
    keyId: signer.keyId,
    ...(extra.sealCredentialId ? { sealCredentialId: extra.sealCredentialId } : {}),
    ...(extra.prevHash ? { prevHash: extra.prevHash } : {}),
  };
  const { signature } = await signer.sign(payload(unsigned));
  return { ...unsigned, signature };
}

export async function verifyReceipt(signer: Signer, receipt: Receipt): Promise<boolean> {
  const { signature, ...rest } = receipt;
  return signer.verify(payload(rest), signature, receipt.keyId);
}

export interface ChainCheck {
  valid: boolean;
  /** Receipts in the chain (receipts issued before v1.5 have no prevHash and are not part of it). */
  length: number;
  /** First receipt whose prevHash does not match the receipt before it (an edit or a deletion before it). */
  brokenAt?: string;
  /** First receipt whose own signature fails (it was edited). */
  tampered?: string;
}

/** Walk the chain oldest → newest: every signature and every link. */
export async function verifyChain(signer: Signer, oldestFirst: Receipt[]): Promise<ChainCheck> {
  const chain = oldestFirst.filter((r) => r.prevHash !== undefined);
  const out: ChainCheck = { valid: true, length: chain.length };
  for (let i = 0; i < chain.length; i++) {
    const r = chain[i]!;
    const expected = i === 0 ? GENESIS : receiptHash(chain[i - 1]!);
    if (!out.brokenAt && r.prevHash !== expected) out.brokenAt = r.id;
    if (!out.tampered && !(await verifyReceipt(signer, r))) out.tampered = r.id;
  }
  out.valid = !out.brokenAt && !out.tampered;
  return out;
}
