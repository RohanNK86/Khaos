/**
 * Mock autopilot API: lets /seal, /autopilot, /weather and /arena render without the MCPify API.
 * The Radar is the real computation over the repo's fixture tools; seals, cascades and the watchdog are simulated.
 */
import { previewDigest, type PortalHealth, type Receipt, type Run, type Tool } from "@mcpify/contracts";
import { matchCascade, radar } from "@mcpify/autopilot";
import { ApiError } from "../lib/api";
import type { AutopilotApi, CascadeRunDetail } from "../lib/autopilot";
import { cascades, fixtureTools, schemes } from "../lib/fixtures";

export const MOCK_FALLBACK_CODE = "246810";
const STEP_MS = 2500;

interface MockData {
  sites: { id: string; name: string }[];
  runs: Run[];
  receipts: Receipt[];
  tools: { versions: Tool[] }[];
}

const b64url = (hex: string) => Buffer.from(hex, "hex").toString("base64url");

/** Mock confirmations get a real digest (as the API gives them) so the seal page can show its seal code. */
export async function withDigest(r: Run): Promise<Run> {
  if (r.need?.kind !== "confirmation" || r.need.digest) return r;
  const digest = await previewDigest({ runId: r.id, stepId: r.need.stepId, toolId: r.toolId, toolVersion: r.toolVersion, preview: r.need.preview });
  r.need = { ...r.need, digest, seal: "human" };
  return r;
}

export function createMockAutopilot(data: MockData, continueRun: (id: string, body: { approve?: boolean; value?: string }) => Promise<Run>): AutopilotApi {
  let registered = 0;
  let mockPassword: string | undefined;
  const health = new Map<string, PortalHealth>();
  const cascadeRuns = new Map<string, { cascadeId: string; startedAt: number }>();
  const run = (id: string) => data.runs.find((r) => r.id === id) ?? (() => { throw new ApiError(`run ${id} not found`, 404); })();
  const approved = () => data.tools.map((t) => t.versions.at(-1)!).filter((t) => t.status === "approved");
  const siteName = (id: string) => data.sites.find((s) => s.id === id)?.name ?? id;

  return {
    listReceipts: async (limit = 20) => data.receipts.slice(0, limit),
    startRun: async ({ toolId, dryRun }) => {
      const template = data.runs.find((r) => r.toolId === toolId && r.status === "dry_run_complete") ?? data.runs[0]!;
      const r: Run = { ...structuredClone(template), id: crypto.randomUUID(), toolId, dryRun, startedAt: new Date().toISOString() };
      data.runs.unshift(r);
      return r;
    },
    answerRun: (id, body) => continueRun(id, body),
    sealStatus: async () => ({ enabled: true, registered, fallback: "code", passwordEnabled: true, passwordSet: mockPassword !== undefined }),
    sealRegisterOptions: async (user) => ({
      challenge: "bW9jay1yZWdpc3RyYXRpb24", rp: { name: "MCPify Human Seal (mock)", id: "localhost" },
      user: { id: "ZGVtbw", name: user, displayName: user }, pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { userVerification: "required" }, attestation: "none",
    }),
    sealRegisterVerify: async () => {
      registered++;
      return { ok: true, credentialId: `mock-credential-${registered}` };
    },
    sealOptions: async (runId) => {
      const r = await withDigest(run(runId));
      if (r.need?.kind !== "confirmation" || !r.need.digest) throw new ApiError(`run ${runId} is not waiting for a sealed confirmation`, 409);
      return { challenge: b64url(r.need.digest), allowCredentials: [], userVerification: "required", fallbackCode: MOCK_FALLBACK_CODE };
    },
    seal: async (runId, body) => {
      const r = await withDigest(run(runId));
      if (r.need?.kind !== "confirmation") throw new ApiError("run is not waiting for a seal", 409);
      const code = (body as { code?: string }).code;
      if (code !== undefined && code !== MOCK_FALLBACK_CODE) throw new ApiError("the code does not match this submission", 403);
      Object.assign(r, { status: "succeeded", need: undefined, endedAt: new Date().toISOString(), receiptId: data.receipts[0]?.id });
      return r;
    },
    sealSetPassword: async ({ password, currentPassword }) => {
      if (password.length < 8) throw new ApiError("the seal password needs at least 8 characters", 400);
      if (mockPassword !== undefined && currentPassword !== mockPassword) throw new ApiError("the current seal password is wrong", 403);
      mockPassword = password;
      return { ok: true };
    },
    sealWithPassword: async (runId, { password, digest }) => {
      const r = await withDigest(run(runId));
      if (r.need?.kind !== "confirmation") throw new ApiError("run is not waiting for a seal", 409);
      if (mockPassword === undefined) throw new ApiError("no seal password is set: set one on /seal/setup", 400);
      if (digest !== r.need.digest) throw new ApiError("the seal does not match this submission (the preview changed): reload the page", 403);
      if (password !== mockPassword) throw new ApiError("wrong seal password", 403);
      Object.assign(r, { status: "succeeded", need: undefined, endedAt: new Date().toISOString(), receiptId: data.receipts[0]?.id });
      return r;
    },
    radar: async (details) => radar(details, fixtureTools(), new Date(), schemes()),
    listCascades: async () => cascades(),
    matchCascade: async (text) => matchCascade(text, cascades()),
    startCascade: async (id) => {
      const c = cascades().find((x) => x.id === id);
      if (!c) throw new ApiError(`cascade ${id} not found`, 404);
      const runId = crypto.randomUUID();
      cascadeRuns.set(runId, { cascadeId: id, startedAt: Date.now() });
      return cascadeView(runId);
    },
    continueCascade: async (id) => cascadeView(id),
    getCascadeRun: async (id) => cascadeView(id),
    watchdog: async () => approved().map((t) => health.get(t.id) ?? { toolId: t.id, toolName: t.name, siteName: siteName(t.siteId), status: "unknown" as const }),
    watchdogCheck: async (toolId) => {
      const now = new Date().toISOString();
      for (const t of approved()) {
        if (toolId && t.id !== toolId) continue;
        const repaired = t.name === "apply_scholarship";
        health.set(t.id, {
          toolId: t.id, toolName: t.name, siteName: siteName(t.siteId), lastCheckAt: now, status: repaired ? "amber" : "green",
          note: repaired ? "The annual income box was renamed (id txtIncome → txtFamIncome); MCPify found it again by its label. Repaired automatically (mock data)." : "All steps passed; nothing was sent (mock data).",
        });
      }
      return approved().map((t) => health.get(t.id)!).filter(Boolean);
    },
    verifyChain: async () => ({ valid: true, length: data.receipts.length }),
  };

  /** A simulated cascade: each step runs for 2.5 s, then the next one starts. */
  function cascadeView(id: string): CascadeRunDetail {
    const st = cascadeRuns.get(id);
    if (!st) throw new ApiError(`cascade run ${id} not found`, 404);
    const steps = cascades().find((c) => c.id === st.cascadeId)?.steps.length ?? 1;
    const done = Math.floor((Date.now() - st.startedAt) / STEP_MS);
    const runs = data.runs.slice(0, Math.min(done + 1, steps));
    const finished = done >= steps;
    return {
      id, cascadeId: st.cascadeId, status: finished ? "succeeded" : "running", current: Math.min(done, steps - 1),
      runIds: runs.map((r) => r.id), runs, startedAt: new Date(st.startedAt).toISOString(),
      ...(finished ? { endedAt: new Date(st.startedAt + steps * STEP_MS).toISOString() } : {}),
    };
  }
}
