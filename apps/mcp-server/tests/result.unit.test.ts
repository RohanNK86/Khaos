import { expect, test } from "vitest";
import type { Run } from "@mcpify/contracts";
import { result } from "../src/mcp.js";

const run = (seal: "any" | "human", extra: Partial<Run> = {}): Run => ({
  id: "run-9", toolId: "t", toolVersion: 1, mode: "owner", dryRun: false, status: "awaiting_confirmation",
  need: { kind: "confirmation", stepId: "submit", preview: [{ label: "Income", value: "180000" }], digest: "0a1b2c3d".repeat(8), seal },
  inputsRedacted: {}, outputs: {}, trace: [], startedAt: "2026-12-01T00:00:00Z", ...extra,
});

test("a sealed confirmation gives seal_url and tells the agent it cannot approve it", () => {
  const r = result({ ...run("human"), sealUrl: "http://localhost:3000/seal/run-9" });
  expect(r.seal_url).toBe("http://localhost:3000/seal/run-9");
  expect(r.message).toMatch(/needs the person's own approval/);
  expect(r.message).toMatch(/open http:\/\/localhost:3000\/seal\/run-9 and approve with their fingerprint or face/);
  expect(r.message).toMatch(/0a1b2c3d/);
  expect(r.message).toMatch(/Then call mcpify_get_run/);
});

test("without sealUrl from the API the default dashboard URL is used; unsealed confirmations are unchanged", () => {
  expect(result(run("human")).seal_url).toBe("http://localhost:3000/seal/run-9");
  const plain = result(run("any"));
  expect(plain.seal_url).toBeUndefined();
  expect(plain.message).toMatch(/Shall I go ahead/);
});
