import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/** One real HTTP request a portal served. No query strings and no raw ids, so no personal data. */
export interface RequestEvent {
  t: number;
  service: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  client: string;
}

const KEEP_MS = 30 * 60_000;
const MAX_EVENTS = 5000;
export const METRICS_PATH = "/__metrics";

/** Process-wide buffer: the four portals run in one process, so any portal's /__metrics shows all of them. */
const events: RequestEvent[] = [];

export function recordEvent(e: RequestEvent): void {
  events.push(e);
  const cutoff = Date.now() - KEEP_MS;
  while (events.length > MAX_EVENTS || (events[0] && events[0].t < cutoff)) events.shift();
}

export function eventsSince(since: number): RequestEvent[] {
  return events.filter((e) => e.t > since);
}

/** Short one-way hash so a session or IP can be counted as an active client without being stored. */
export function clientId(raw: string): string {
  return createHash("sha256").update(raw).digest("hex").slice(0, 10);
}

/** Times every request of one portal and serves the buffer at GET /__metrics?since=<epoch ms>. */
export function metricsMiddleware(service: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path === METRICS_PATH) {
      res.setHeader("cache-control", "no-store");
      res.json({ events: eventsSince(Number(req.query.since) || 0) });
      return;
    }
    const start = process.hrtime.bigint();
    res.on("finish", () => {
      const sid = typeof res.locals.sid === "string" ? res.locals.sid : `${req.ip}|${req.headers["user-agent"] ?? ""}`;
      recordEvent({
        t: Date.now(),
        service,
        method: req.method,
        path: req.path.slice(0, 120),
        status: res.statusCode,
        ms: Number(process.hrtime.bigint() - start) / 1e6,
        client: clientId(sid),
      });
    });
    next();
  };
}
