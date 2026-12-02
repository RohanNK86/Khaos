import { describe, expect, it } from "vitest";
import { percentile, SERVER_CLIENT, summarize, type RequestEvent } from "./metrics";

const NOW = Date.UTC(2026, 11, 2, 10, 30, 30);
const ev = (agoMs: number, over: Partial<RequestEvent> = {}): RequestEvent => ({
  t: NOW - agoMs, service: "portal:shop", method: "GET", path: "/", status: 200, ms: 10, client: "a", ...over,
});

describe("summarize", () => {
  it("counts traffic, errors, latency and active users from real events", () => {
    const events = [
      ev(1_000, { ms: 10 }),
      ev(2_000, { ms: 30, status: 404, client: "b" }),
      ev(3_000, { ms: 500, status: 500, client: "b" }),
      ev(4_000, { service: "dashboard", status: null, ms: null, client: "c" }),
      ev(5_000, { service: "api", client: SERVER_CLIENT, ms: 20 }),
      ev(3 * 60_000, { ms: 40 }),
      ev(40 * 60_000), // outside the 30-minute window
    ];
    const s = summarize(events, NOW);
    expect(s.lastMinute.requests).toBe(5);
    expect(s.lastMinute.errors).toBe(2);
    expect(s.lastMinute.errorRate).toBeCloseTo(2 / 4); // the page view has no status
    expect(s.last5Min.requests).toBe(6);
    expect(s.last5Min.avgMs).toBeCloseTo((10 + 30 + 500 + 20 + 40) / 5);
    expect(s.last5Min.p95Ms).toBe(500);
    expect(s.activeUsers.last5Min).toBe(3); // a, b on the shop + c on the dashboard; the server is not a user
    expect(s.total.requests).toBe(6);
    expect(s.perMinute).toHaveLength(30);
    expect(s.perMinute.at(-1)!.requests).toBe(5);
    expect(s.services[0]!.service).toBe("portal:shop");
    expect(s.recent[0]!.t).toBe(NOW - 1_000);
  });

  it("returns empty windows when nothing happened", () => {
    const s = summarize([], NOW);
    expect(s.total).toEqual({ requests: 0, errors: 0, errorRate: null, avgMs: null, p95Ms: null });
  });
});

describe("percentile", () => {
  it("uses the nearest-rank method", () => {
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(xs, 95)).toBe(95);
    expect(percentile([7], 95)).toBe(7);
  });
});
