/** Next instrumentation: times every server-side fetch (dashboard → API) and records render errors for /observability. */
import type { Instrumentation } from "next";
import { recordEvent, SERVER_CLIENT } from "./lib/metrics";

export function register(): void {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as typeof globalThis & { __mcpifyFetchTimed?: boolean };
  if (g.__mcpifyFetchTimed) return;
  g.__mcpifyFetchTimed = true;
  const original = globalThis.fetch;
  const apiBase = (process.env.API_URL || "http://localhost:4000").replace(/\/+$/, "");
  globalThis.fetch = async (input, init) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    // the dashboard polling the portals' metrics is not application traffic
    if (href.includes("/__metrics")) return original(input, init);
    const url = new URL(href, "http://localhost");
    const service = href.startsWith(apiBase) ? "api" : `upstream:${url.host}`;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const start = performance.now();
    const done = (status: number) =>
      recordEvent({ t: Date.now(), service, method, path: url.pathname.slice(0, 120), status, ms: performance.now() - start, client: SERVER_CLIENT });
    try {
      const res = await original(input, init);
      done(res.status);
      return res;
    } catch (e) {
      done(0);
      throw e;
    }
  };
}

export const onRequestError: Instrumentation.onRequestError = (_err, request) => {
  recordEvent({
    t: Date.now(),
    service: "dashboard",
    method: request.method,
    path: (request.path.split("?")[0] ?? "").slice(0, 120),
    status: 500,
    ms: null,
    client: SERVER_CLIENT,
  });
};
