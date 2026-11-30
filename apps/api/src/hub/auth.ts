import { randomBytes } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { HubAuthConfig } from "@mcpify/contracts";
import { HttpError } from "../http.js";
import type { HubStore, UserRow } from "./store.js";

/** Hub sign-in settings, read from the environment on each call (tests change them). */
export function hubEnv() {
  const env = process.env;
  const github = Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
  return {
    github,
    /** Local sign-in by name: only when GitHub is not configured (laptops), unless HUB_DEV_LOGIN=0. */
    dev: !github && env.HUB_DEV_LOGIN !== "0",
    clientId: env.GITHUB_CLIENT_ID ?? "",
    clientSecret: env.GITHUB_CLIENT_SECRET ?? "",
    apiUrl: (env.PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, ""),
    webUrl: (env.HUB_WEB_URL || "http://localhost:3000").replace(/\/+$/, ""),
    maintainers: new Set((env.HUB_MAINTAINERS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)),
  };
}

export const authConfig = (): HubAuthConfig => {
  const e = hubEnv();
  return { github: e.github, dev: e.dev };
};

/** Maintainers verify tools. In local mode (no GitHub) everyone is one, so the demo works on any laptop. */
export function isMaintainer(user: Pick<UserRow, "login">): boolean {
  const e = hubEnv();
  return e.dev || e.maintainers.has(user.login.toLowerCase());
}

export const LOGIN_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

/** Short-lived values kept in memory: OAuth `state`s and one-time tickets that hand a session to the web app. */
export class OneTimeCodes<T> {
  private items = new Map<string, { value: T; exp: number }>();
  constructor(private ttlMs: number) {}

  issue(value: T): string {
    const now = Date.now();
    for (const [k, v] of this.items) if (v.exp < now) this.items.delete(k);
    const code = randomBytes(24).toString("base64url");
    this.items.set(code, { value, exp: now + this.ttlMs });
    return code;
  }

  take(code: string): T | undefined {
    const hit = this.items.get(code);
    this.items.delete(code);
    return hit && hit.exp >= Date.now() ? hit.value : undefined;
  }
}

export function githubAuthorizeUrl(state: string): string {
  const e = hubEnv();
  const q = new URLSearchParams({ client_id: e.clientId, redirect_uri: `${e.apiUrl}/hub/auth/github/callback`, state, scope: "read:user", allow_signup: "true" });
  return `https://github.com/login/oauth/authorize?${q}`;
}

/** Exchange the OAuth code for the user's public GitHub profile (the access token is used once and never stored). */
export async function githubProfile(code: string): Promise<{ githubId: string; login: string; name?: string; avatarUrl?: string }> {
  const e = hubEnv();
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ client_id: e.clientId, client_secret: e.clientSecret, code, redirect_uri: `${e.apiUrl}/hub/auth/github/callback` }),
    signal: AbortSignal.timeout(10_000),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!token.access_token) throw new HttpError(401, `GitHub sign-in failed: ${token.error_description ?? "no access token"}`);
  const userRes = await fetch("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token.access_token}`, accept: "application/vnd.github+json", "user-agent": "MCPify-Hub" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!userRes.ok) throw new HttpError(401, `GitHub sign-in failed: profile request returned ${userRes.status}`);
  const u = (await userRes.json()) as { id: number; login: string; name?: string | null; avatar_url?: string };
  return { githubId: String(u.id), login: u.login, ...(u.name ? { name: u.name } : {}), ...(u.avatar_url ? { avatarUrl: u.avatar_url } : {}) };
}

function bearer(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  return h?.startsWith("Bearer ") ? h.slice(7).trim() || undefined : undefined;
}

/** The signed-in Hub user, if the request carries a valid session token. */
export async function viewerOf(hub: HubStore, req: FastifyRequest): Promise<UserRow | undefined> {
  const token = bearer(req);
  return token ? hub.userByToken(token) : undefined;
}

export async function mustViewer(hub: HubStore, req: FastifyRequest): Promise<UserRow> {
  const user = await viewerOf(hub, req);
  if (!user) throw new HttpError(401, "sign in to the MCPify Hub first");
  return user;
}

export const tokenOf = bearer;
