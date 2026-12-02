import { localEvents, summarize, WINDOW_MIN, type RequestEvent } from "../../../lib/metrics";

/** All four portals run in one process, so one portal's /__metrics returns every portal's requests. */
function portalsBase(): string {
  return (process.env.PORTALS_METRICS_URL || process.env.PORTAL_SCHOLARSHIP_URL || process.env.PORTAL_URL || "http://localhost:5101").replace(/\/+$/, "");
}

async function portalEvents(since: number): Promise<RequestEvent[] | null> {
  try {
    const res = await fetch(`${portalsBase()}/__metrics?since=${since}`, { cache: "no-store", signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const body = (await res.json()) as { events?: RequestEvent[] };
    return (body.events ?? []).map((e) => ({ ...e, service: `portal:${e.service}` }));
  } catch {
    return null;
  }
}

/** Live summary for the /observability page (polled every 2 s). */
export async function GET() {
  const now = Date.now();
  const portals = await portalEvents(now - WINDOW_MIN * 60_000);
  const summary = summarize([...localEvents(), ...(portals ?? [])], now, { dashboard: "ok", portals: portals ? "ok" : "unreachable" });
  return Response.json(summary, { headers: { "cache-control": "no-store" } });
}
