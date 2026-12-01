import { describe, expect, it } from "vitest";
import type { HubListingView } from "@mcpify/contracts";
import { loadMockData } from "../mock/client";
import { adoptable, mainMcpUrl, needsHuman, riskSummary } from "./catalog";

const tool = loadMockData().tools[0]!.versions[0]!;

describe("catalog helpers", () => {
  it("summarises step risks in read → auth order", () => {
    const steps = [{ risk: "commit" }, { risk: "fill" }, { risk: "fill" }, { risk: "auth" }] as never;
    expect(riskSummary({ steps })).toBe("2 fill · 1 commit · 1 auth");
    expect(needsHuman({ steps })).toBe(true);
    expect(riskSummary(tool)).toMatch(/\d+ (read|fill|commit|auth)/);
  });

  it("main MCP URL from env", () => {
    expect(mainMcpUrl({})).toBe("http://localhost:4100/mcp");
    expect(mainMcpUrl({ MCP_LIVE_URL: "https://mcp.x.org/" })).toBe("https://mcp.x.org/mcp");
    expect(mainMcpUrl({ PUBLIC_MCP_URL: "https://mcp.x.org/mcp" })).toBe("https://mcp.x.org/mcp");
  });

  it("adoptable: skips adopted tools and names already official", () => {
    const l = (name: string, adoptedAs?: string) => ({ toolId: name, tool: { name }, ...(adoptedAs ? { adoptedAs } : {}) }) as unknown as HubListingView;
    const out = adoptable([l("a"), l("b", "x"), l("c")], [{ name: "c", status: "approved" }, { name: "a", status: "disabled" }]);
    expect(out.map((x) => x.toolId)).toEqual(["a"]);
  });
});
