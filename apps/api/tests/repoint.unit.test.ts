import { expect, test } from "vitest";
import { portalRepointer } from "../src/repoint-portals.js";

const env = {
  PORTAL_SCHOLARSHIP_URL: "https://scholarship.mcpifyscsr.xyz",
  PORTAL_BUSPASS_URL: "https://buspass.mcpifyscsr.xyz/",
};

test("old domains and localhost fixtures move to the current portal; everything else stays", () => {
  const repoint = portalRepointer(env);
  const tool = JSON.stringify({
    startUrl: "https://buspass.16-176-117-1.sslip.io/status",
    steps: [{ url: "http://localhost:5101/apply" }, { url: "https://scholarship.mcpifyscsr.xyz/done" }],
    other: "https://fees.16-176-117-1.sslip.io/ and https://example.com/buspass.x.y and https://buspasses.gov.in/",
  });
  expect(JSON.parse(repoint(tool))).toEqual({
    startUrl: "https://buspass.mcpifyscsr.xyz/status",
    steps: [{ url: "https://scholarship.mcpifyscsr.xyz/apply" }, { url: "https://scholarship.mcpifyscsr.xyz/done" }],
    other: "https://fees.16-176-117-1.sslip.io/ and https://example.com/buspass.x.y and https://buspasses.gov.in/",
  });
  expect(repoint(repoint(tool))).toBe(repoint(tool));
});

test("without PORTAL_* settings (laptops) nothing changes", () => {
  const s = "https://buspass.16-176-117-1.sslip.io/status http://localhost:5103/";
  expect(portalRepointer({})(s)).toBe(s);
});
