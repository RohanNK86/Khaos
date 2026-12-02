import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createShopPortal } from "../src/index.js";
import type { RequestEvent } from "../src/shared/metrics.js";

describe("portal metrics", () => {
  let base = "";
  let close = () => {};
  beforeAll(async () => {
    const server = createShopPortal().listen(0);
    await new Promise((r) => server.once("listening", r));
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  });
  afterAll(() => close());

  it("records every real request with status and latency, without query strings", async () => {
    const since = Date.now() - 1;
    await fetch(`${base}/track?orderId=DB-ORD-100245&mobile=9876543210`);
    await fetch(`${base}/no-such-page`);
    const { events } = (await (await fetch(`${base}/__metrics?since=${since}`)).json()) as { events: RequestEvent[] };
    const mine = events.filter((e) => e.service === "shop");
    expect(mine.map((e) => [e.path, e.status])).toEqual([["/track", 200], ["/no-such-page", 404]]);
    expect(mine.every((e) => e.ms >= 0 && e.client.length === 10)).toBe(true);
    expect(JSON.stringify(events)).not.toContain("9876543210");
  });
});
