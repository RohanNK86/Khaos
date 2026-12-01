import { describe, expect, test } from "vitest";
import { loadFixtures, portalUrlRewrite } from "../src/seed.js";

describe("deployed portal URLs", () => {
  test("unset (laptops): fixtures stay on localhost", () => {
    const fx = loadFixtures(portalUrlRewrite({}));
    expect(fx.sites.map((s) => s.origin)).toEqual(["http://localhost:5101", "http://localhost:5102", "http://localhost:5103", "http://localhost:5104"]);
  });

  test("set (AWS): sites and every tool URL point at the public portals", () => {
    const fx = loadFixtures(portalUrlRewrite({
      PORTAL_SCHOLARSHIP_URL: "https://scholarship.demo.xyz/", PORTAL_FEES_URL: "https://fees.demo.xyz", PORTAL_BUSPASS_URL: "https://buspass.demo.xyz",
      PORTAL_SHOP_URL: "https://shop.demo.xyz",
    }));
    expect(fx.sites.map((s) => s.origin)).toEqual(["https://scholarship.demo.xyz", "https://fees.demo.xyz", "https://buspass.demo.xyz", "https://shop.demo.xyz"]);
    expect(fx.tools.length).toBeGreaterThan(0);
    expect(JSON.stringify(fx.tools)).not.toContain("localhost:510");
    expect(fx.tools.find((t) => t.name === "check_dues")?.startUrl).toBe("https://fees.demo.xyz/login");
  });
});
