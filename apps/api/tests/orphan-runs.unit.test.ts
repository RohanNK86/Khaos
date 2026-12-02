/** Runs left waiting by a server restart: cancel marks them stopped; continue still refuses. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { Run } from "@mcpify/contracts";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { RunManager } from "../src/runs/run-manager.js";
import { MemoryStore } from "./memory-store.js";

const orphan: Run = {
  id: "orphan-1", toolId: "t", toolVersion: 1, mode: "owner", dryRun: false, status: "awaiting_user_input",
  need: { kind: "user_input", stepId: "enter_otp", param: "otp", prompt: "OTP?", sensitive: true },
  inputsRedacted: {}, outputs: {}, trace: [], startedAt: new Date().toISOString(),
};

function manager(store: MemoryStore) {
  const dir = mkdtempSync(join(tmpdir(), "mcpify-orphan-"));
  return new RunManager({
    store: store.asStore(), blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")),
    headless: true, showActions: false, humanSeal: false,
  });
}

test("cancelling a run the server no longer holds marks it stopped", async () => {
  const store = new MemoryStore();
  await store.saveRun(orphan);
  const runs = manager(store);
  await expect(runs.continue("orphan-1", { value: "123456" })).rejects.toThrow(/no longer live/);

  const stopped = await runs.cancel("orphan-1");
  expect(stopped).toMatchObject({ id: "orphan-1", status: "stopped" });
  expect(stopped.need).toBeUndefined();
  expect(stopped.endedAt).toBeDefined();
  expect(store.runs.get("orphan-1")?.status).toBe("stopped");
  expect(await runs.cancel("orphan-1")).toMatchObject({ status: "stopped" });
});
