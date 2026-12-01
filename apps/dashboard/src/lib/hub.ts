/** Server-only client for the MCPify Hub API (01-CONTRACTS §17). The session token lives in an httpOnly cookie. */
import { cookies } from "next/headers";
import {
  AdoptResultSchema,
  SiteCatalogSchema,
  HubAuthConfigSchema,
  HubFixSchema,
  HubHealthSchema,
  HubLeaderSchema,
  HubListingViewSchema,
  HubMeSchema,
  HubQuestionSchema,
  HubThreadSchema,
  HubRequestSchema,
  HubSessionSchema,
  type HubMe,
} from "@mcpify/contracts";
import { z } from "zod";
import { ApiError } from "./api";
import { apiUrl } from "./source";

export const HUB_COOKIE = "mcpify_hub";
/** HUB_COOKIE_DOMAIN (e.g. the deploy's DOMAIN) shares the sign-in between the hub host and the owner dashboard host. */
export const HUB_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
  secure: process.env.NODE_ENV === "production",
  ...(process.env.HUB_COOKIE_DOMAIN ? { domain: process.env.HUB_COOKIE_DOMAIN } : {}),
};

export async function hubToken(): Promise<string | undefined> {
  return (await cookies()).get(HUB_COOKIE)?.value;
}

async function call<S extends z.ZodType>(schema: S, method: "GET" | "POST", path: string, body?: unknown): Promise<z.infer<S>> {
  const token = await hubToken();
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${apiUrl({ API_URL: process.env.API_URL }).replace(/\/+$/, "")}${path}`, {
    method,
    headers,
    cache: "no-store",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: unknown = await res.json().catch(() => undefined);
  if (!res.ok) throw new ApiError((json as { error?: string } | undefined)?.error ?? `${method} ${path} failed`, res.status);
  return schema.parse(json);
}

const enc = encodeURIComponent;
const on = (v: boolean) => ({ on: v });

export const hub = {
  authConfig: () => call(HubAuthConfigSchema, "GET", "/hub/auth/config"),
  exchange: (ticket: string) => call(HubSessionSchema, "POST", "/hub/auth/exchange", { ticket }),
  devLogin: (login: string) => call(HubSessionSchema, "POST", "/hub/auth/dev", { login }),
  logout: () => call(z.object({ ok: z.boolean() }), "POST", "/hub/auth/logout", {}),
  rotateKey: () => call(z.object({ mcpKey: z.string() }), "POST", "/hub/me/mcp-key", {}),

  list: (q: { q?: string; sort?: string; author?: string } = {}) => {
    const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => Boolean(e[1]))).toString();
    return call(HubListingViewSchema.array(), "GET", `/hub/tools${s ? `?${s}` : ""}`);
  },
  get: (id: string) => call(HubListingViewSchema, "GET", `/hub/tools/${enc(id)}`),
  publish: (body: { draftToolId: string; summary: string; tags: string[]; exampleInputs: Record<string, string>; requestId?: string }) =>
    call(HubListingViewSchema, "POST", "/hub/tools", body),
  check: (id: string) => call(HubHealthSchema, "POST", `/hub/tools/${enc(id)}/check`, {}),
  verify: (id: string) => call(HubListingViewSchema, "POST", `/hub/tools/${enc(id)}/verify`, {}),
  star: (id: string, v: boolean) => call(HubListingViewSchema, "POST", `/hub/tools/${enc(id)}/star`, on(v)),
  install: (id: string, v: boolean) => call(HubListingViewSchema, "POST", `/hub/tools/${enc(id)}/install`, on(v)),
  fixes: (id: string) => call(HubFixSchema.array(), "GET", `/hub/tools/${enc(id)}/fixes`),
  proposeFix: (id: string, body: { draftToolId: string; note: string }) => call(HubFixSchema, "POST", `/hub/tools/${enc(id)}/fixes`, body),
  decideFix: (fixId: string, accept: boolean) => call(HubFixSchema, "POST", `/hub/fixes/${enc(fixId)}/decide`, { accept }),
  requests: () => call(HubRequestSchema.array(), "GET", "/hub/requests"),
  createRequest: (body: { siteUrl: string; title: string; detail: string }) => call(HubRequestSchema, "POST", "/hub/requests", body),
  leaderboard: () => call(HubLeaderSchema.array(), "GET", "/hub/leaderboard"),
  /** §22: official copy of a Hub tool on its website (Hub maintainer session). */
  adopt: (id: string, siteId: string) => call(AdoptResultSchema, "POST", `/hub/tools/${enc(id)}/adopt`, { siteId }),
  catalog: (siteId: string) => call(SiteCatalogSchema, "GET", `/sites/${enc(siteId)}/catalog`),

  questions: (q: { q?: string; sort?: string; kind?: string; toolId?: string } = {}) => {
    const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => Boolean(e[1]))).toString();
    return call(HubQuestionSchema.array(), "GET", `/hub/questions${s ? `?${s}` : ""}`);
  },
  thread: (id: string) => call(HubThreadSchema, "GET", `/hub/questions/${enc(id)}`),
  ask: (body: { kind: "question" | "tutorial"; title: string; body: string; toolId?: string; siteUrl?: string; tags: string[] }) =>
    call(HubThreadSchema, "POST", "/hub/questions", body),
  answer: (id: string, body: string) => call(HubThreadSchema, "POST", `/hub/questions/${enc(id)}/answers`, { body }),
  vote: (id: string, kind: "star" | "want", v: boolean) => call(HubThreadSchema, "POST", `/hub/questions/${enc(id)}/vote`, { kind, on: v }),
  starAnswer: (id: string, v: boolean) => call(HubThreadSchema, "POST", `/hub/answers/${enc(id)}/star`, on(v)),
  accept: (id: string) => call(HubThreadSchema, "POST", `/hub/answers/${enc(id)}/accept`, {}),
  explainer: (id: string) => call(HubThreadSchema, "POST", `/hub/questions/${enc(id)}/explainer`, {}),
};

/** The signed-in user, or undefined (also when the session expired or the API is down). */
export async function hubMe(): Promise<HubMe | undefined> {
  if (!(await hubToken())) return undefined;
  return call(HubMeSchema, "GET", "/hub/me").catch(() => undefined);
}

/** Personal MCP endpoint shown to the user. */
export function personalMcpUrl(mcpKey: string): string {
  const base = (process.env.PUBLIC_MCP_URL || process.env.MCP_LIVE_URL || "http://localhost:4100").replace(/\/mcp\/?$/, "").replace(/\/+$/, "");
  return `${base}/u/${mcpKey}/mcp`;
}
