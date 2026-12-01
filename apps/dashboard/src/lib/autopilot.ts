/** Autopilot (01-CONTRACTS §21) shapes and API calls used by the dashboard. */
import {
  CascadeRunSchema, CascadeSchema, PortalHealthSchema, ReceiptSchema, RunSchema, SealStatusSchema,
  type Cascade, type CascadeRun, type PortalHealth, type Receipt, type Run, type SealStatus,
} from "@mcpify/contracts";
import type { RadarResult } from "@mcpify/autopilot";
import { z } from "zod";

export type { RadarItem, RadarResult, Verdict } from "@mcpify/autopilot";

export type { SealStatus } from "@mcpify/contracts";

/** WebAuthn request options from the API (challenge = the run's preview digest), plus the fallback code when on. */
export interface SealOptions {
  challenge: string;
  fallbackCode?: string;
  [k: string]: unknown;
}

export interface ChainStatus {
  valid: boolean;
  length: number;
  brokenAt?: string;
  tampered?: string;
  position?: number;
}

export type CascadeRunDetail = CascadeRun & { runs: Run[] };
export type ContinueResult = Run & { sealUrl?: string };

/** The autopilot calls (implemented over HTTP and by the mock client). */
export interface AutopilotApi {
  listReceipts(limit?: number): Promise<Receipt[]>;
  startRun(body: { toolId: string; inputs: Record<string, unknown>; dryRun: boolean }): Promise<Run>;
  answerRun(id: string, body: { approve?: boolean; value?: string }): Promise<ContinueResult>;
  sealStatus(): Promise<SealStatus>;
  sealRegisterOptions(user: string): Promise<Record<string, unknown>>;
  sealRegisterVerify(response: unknown): Promise<{ ok: boolean; credentialId: string }>;
  sealOptions(runId: string): Promise<SealOptions>;
  seal(runId: string, body: unknown): Promise<Run>;
  /** Set or change the seal password (`currentPassword` once one is set). */
  sealSetPassword(body: { password: string; currentPassword?: string }): Promise<{ ok: boolean }>;
  /** Approve the run's sealed step with the seal password; `digest` = the preview digest shown on the page. */
  sealWithPassword(runId: string, body: { password: string; digest: string }): Promise<Run>;
  radar(details: Record<string, string>): Promise<RadarResult>;
  listCascades(): Promise<Cascade[]>;
  matchCascade(text: string): Promise<{ cascade?: Cascade; confidence: number }>;
  startCascade(id: string, details: Record<string, string>, dryRun: boolean): Promise<CascadeRun>;
  continueCascade(id: string, details: Record<string, string>): Promise<CascadeRun>;
  getCascadeRun(id: string): Promise<CascadeRunDetail>;
  watchdog(): Promise<PortalHealth[]>;
  watchdogCheck(toolId?: string): Promise<PortalHealth[]>;
  verifyChain(receiptId?: string): Promise<ChainStatus>;
}

type Call = <T>(parse: (v: unknown) => T, method: string, path: string, body?: unknown) => Promise<T>;

const obj = <T,>(keys: string[]) => (v: unknown): T => {
  if (typeof v !== "object" || v === null || keys.some((k) => !(k in v))) throw new Error(`expected an object with ${keys.join(", ")}`);
  return v as T;
};
const zp = <T,>(schema: { parse(v: unknown): T }) => (v: unknown) => schema.parse(v);
const enc = encodeURIComponent;

/** HTTP implementation, built on the dashboard client's `call` (errors become ApiError). */
export function autopilotHttp(call: Call): AutopilotApi {
  return {
    listReceipts: (limit = 20) => call(zp(ReceiptSchema.array()), "GET", `/receipts?limit=${limit}`),
    startRun: (body) => call(zp(RunSchema), "POST", "/runs", { ...body, mode: "owner" }),
    answerRun: (id, body) => call(zp(RunSchema.extend({ sealUrl: z.string().optional() })), "POST", `/runs/${enc(id)}/continue`, body),
    sealStatus: () => call(zp(SealStatusSchema), "GET", "/seal/status"),
    sealRegisterOptions: (user) => call(obj<Record<string, unknown>>(["challenge"]), "POST", "/seal/register/options", { user }),
    sealRegisterVerify: (response) => call(obj<{ ok: boolean; credentialId: string }>(["ok"]), "POST", "/seal/register/verify", response),
    sealOptions: (runId) => call(obj<SealOptions>(["challenge"]), "GET", `/runs/${enc(runId)}/seal/options`),
    seal: (runId, body) => call(zp(RunSchema), "POST", `/runs/${enc(runId)}/seal`, body),
    sealSetPassword: (body) => call(obj<{ ok: boolean }>(["ok"]), "POST", "/seal/password", body),
    sealWithPassword: (runId, body) => call(zp(RunSchema), "POST", `/runs/${enc(runId)}/seal/password`, body),
    radar: (details) => call(obj<RadarResult>(["items", "unclaimedInr"]), "POST", "/radar", { details }),
    listCascades: () => call(zp(CascadeSchema.array()), "GET", "/cascades"),
    matchCascade: (text) => call(obj<{ cascade?: Cascade; confidence: number }>(["confidence"]), "POST", "/cascades/match", { text }),
    startCascade: (id, details, dryRun) => call(zp(CascadeRunSchema), "POST", `/cascades/${enc(id)}/start`, { details, dryRun }),
    continueCascade: (id, details) => call(zp(CascadeRunSchema), "POST", `/cascades/runs/${enc(id)}/continue`, { details }),
    getCascadeRun: (id) => call(zp(CascadeRunSchema.extend({ runs: RunSchema.array() })), "GET", `/cascades/runs/${enc(id)}`),
    watchdog: () => call(zp(PortalHealthSchema.array()), "GET", "/watchdog"),
    watchdogCheck: (toolId) => call(zp(PortalHealthSchema.array()), "POST", "/watchdog/check", toolId ? { toolId } : {}),
    verifyChain: (receiptId) => call(obj<ChainStatus>(["valid", "length"]), "GET", `/receipts/chain/verify${receiptId ? `?receiptId=${enc(receiptId)}` : ""}`),
  };
}

/** Indian-style rupees: 15600 → "₹15,600". */
export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Every run warning ("prompt injection" reports), newest run first. */
export function attackLog(runs: Run[]): { runId: string; stepId: string; text: string; at: string }[] {
  return runs.flatMap((r) => r.trace.flatMap((t) => (t.warnings ?? []).map((text) => ({ runId: r.id, stepId: t.stepId, text, at: t.startedAt }))));
}
