import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { Receipt, Run, Tool } from "@mcpify/contracts";
import { FsBlobStore, LocalEd25519Signer, issueReceipt, verifyReceipt } from "../src/index.js";

const dir = mkdtempSync(join(tmpdir(), "mcpify-storage-"));

test("blob store round-trips by sha256 id", async () => {
  const s = new FsBlobStore(join(dir, "blobs"));
  const id = await s.put("<html>hi</html>", "text/html");
  expect(id).toMatch(/^[a-f0-9]{64}$/);
  expect((await s.get(id))?.content.toString()).toBe("<html>hi</html>");
  expect(await s.get("../etc/passwd")).toBeNull();
});

test("receipt verifies, and tampering breaks it", async () => {
  const signer = new LocalEd25519Signer(join(dir, "keys"));
  const tool = { id: "t", version: 1, steps: [], inputSchema: {} } as unknown as Tool;
  const run = { id: "r", outputs: { application_id: "SSP-2026-000123" }, trace: [] } as unknown as Run;
  const receipt = await issueReceipt(signer, tool, run, {}, "http://localhost:5101");
  expect(await verifyReceipt(signer, receipt)).toBe(true);
  expect(await verifyReceipt(signer, { ...receipt, outputs: { application_id: "SSP-2026-999999" } })).toBe(false);
});

test("receipt chain: three receipts verify; editing the middle one breaks the link at the third", async () => {
  const { GENESIS, receiptHash, verifyChain } = await import("../src/index.js");
  const signer = new LocalEd25519Signer(join(dir, "keys"));
  const tool = { id: "t", version: 1, steps: [], inputSchema: {} } as unknown as Tool;
  const chain: Receipt[] = [];
  for (let i = 0; i < 3; i++) {
    const run = { id: `r${i}`, outputs: { application_id: `SSP-2026-00000${i}` }, trace: [] } as unknown as Run;
    chain.push(await issueReceipt(signer, tool, run, {}, "http://localhost:5101", { prevHash: i === 0 ? GENESIS : receiptHash(chain[i - 1]!) }));
  }
  expect(chain[0]!.prevHash).toBe("genesis");
  expect(await verifyChain(signer, chain)).toEqual({ valid: true, length: 3 });
  // prevHash is signed: changing it breaks the receipt's own signature
  expect(await verifyReceipt(signer, { ...chain[1]!, prevHash: "genesis" })).toBe(false);

  const edited = [chain[0]!, { ...chain[1]!, outputs: { application_id: "SSP-2026-999999" } }, chain[2]!];
  expect(await verifyChain(signer, edited)).toEqual({ valid: false, length: 3, brokenAt: chain[2]!.id, tampered: chain[1]!.id });
  // deleting the middle one also breaks the link at the third
  expect(await verifyChain(signer, [chain[0]!, chain[2]!])).toMatchObject({ valid: false, brokenAt: chain[2]!.id });
  expect(await verifyChain(signer, [])).toEqual({ valid: true, length: 0 });
});
