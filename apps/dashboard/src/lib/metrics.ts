/**
 * Observability: real request events and the numbers the /observability page shows.
 * Events come from the portals (GET /__metrics) and from this dashboard (proxy.ts page views,
 * instrumentation.ts upstream API calls and render errors). Nothing here is simulated.
 */

/** One HTTP request. `status`/`ms` are null for dashboard page views (the proxy runs before the page renders). */
export interface RequestEvent {
  t: number;
  service: string;
  method: string;
  path: string;
  status: number | null;
  ms: number | null;
  client: string;
}

/** Calls the dashboard server makes on nobody's behalf (no browser): not an active user. */
export const SERVER_CLIENT = "server";
export const WINDOW_MIN = 30;
const KEEP_MS = WINDOW_MIN * 60_000;
const MAX_EVENTS = 5000;
const ACTIVE_MS = 5 * 60_000;

interface Store { events: RequestEvent[] }
/** On globalThis so the proxy, instrumentation and route handler bundles share one buffer. */
const store = ((globalThis as { __mcpifyMetrics?: Store }).__mcpifyMetrics ??= { events: [] });

export function recordEvent(e: RequestEvent): void {
  const events = store.events;
  events.push(e);
  const cutoff = Date.now() - KEEP_MS;
  while (events.length > MAX_EVENTS || (events[0] && events[0].t < cutoff)) events.shift();
}

export function localEvents(): RequestEvent[] {
  return [...store.events];
}

export const isError = (e: RequestEvent) => e.status !== null && (e.status === 0 || e.status >= 400);

export function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? null;
}

export interface Window {
  requests: number;
  errors: number;
  /** errors / requests with a known status, 0–1; null when none had a status */
  errorRate: number | null;
  avgMs: number | null;
  p95Ms: number | null;
}

export function windowStats(events: RequestEvent[]): Window {
  const timed = events.flatMap((e) => (e.ms === null ? [] : [e.ms])).sort((a, b) => a - b);
  const withStatus = events.filter((e) => e.status !== null).length;
  const errors = events.filter(isError).length;
  return {
    requests: events.length,
    errors,
    errorRate: withStatus ? errors / withStatus : null,
    avgMs: timed.length ? timed.reduce((a, b) => a + b, 0) / timed.length : null,
    p95Ms: percentile(timed, 95),
  };
}

export interface Summary {
  now: number;
  windowMin: number;
  lastMinute: Window;
  last5Min: Window;
  total: Window;
  activeUsers: { last1Min: number; last5Min: number };
  perMinute: (Window & { t: number })[];
  services: (Window & { service: string; lastSeen: number })[];
  recent: RequestEvent[];
  sources: Record<string, "ok" | "unreachable">;
}

const activeClients = (events: RequestEvent[], since: number) =>
  new Set(events.filter((e) => e.t >= since && e.client !== SERVER_CLIENT).map((e) => `${e.service.split(":")[0]}|${e.client}`)).size;

export function summarize(all: RequestEvent[], now: number, sources: Summary["sources"] = {}): Summary {
  const events = all.filter((e) => e.t > now - KEEP_MS && e.t <= now).sort((a, b) => a.t - b.t);
  const after = (ms: number) => events.filter((e) => e.t > now - ms);
  const minuteStart = Math.floor(now / 60_000) * 60_000;
  const perMinute = Array.from({ length: WINDOW_MIN }, (_, i) => {
    const t = minuteStart - (WINDOW_MIN - 1 - i) * 60_000;
    return { t, ...windowStats(events.filter((e) => e.t >= t && e.t < t + 60_000)) };
  });
  const byService = new Map<string, RequestEvent[]>();
  for (const e of events) byService.set(e.service, [...(byService.get(e.service) ?? []), e]);
  return {
    now,
    windowMin: WINDOW_MIN,
    lastMinute: windowStats(after(60_000)),
    last5Min: windowStats(after(ACTIVE_MS)),
    total: windowStats(events),
    activeUsers: { last1Min: activeClients(events, now - 60_000), last5Min: activeClients(events, now - ACTIVE_MS) },
    perMinute,
    services: [...byService].map(([service, es]) => ({ service, lastSeen: es.at(-1)!.t, ...windowStats(es) })).sort((a, b) => b.requests - a.requests),
    recent: events.slice(-50).reverse(),
    sources,
  };
}
