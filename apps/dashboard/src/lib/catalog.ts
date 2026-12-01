/** Per-website catalog helpers (01-CONTRACTS §22). Pure, unit-tested. */
import type { HubListingView, RiskClass, Tool } from "@mcpify/contracts";

const RISK_ORDER: RiskClass[] = ["read", "fill", "commit", "auth"];

/** "4 fill · 1 commit · 1 auth": how many steps of each risk class a tool has. */
export function riskSummary(tool: Pick<Tool, "steps">): string {
  const n = (r: RiskClass) => tool.steps.filter((s) => s.risk === r).length;
  return RISK_ORDER.filter((r) => n(r) > 0).map((r) => `${n(r)} ${r}`).join(" · ");
}

/** Does the tool have a step a person must do (login, OTP, CAPTCHA, payment)? */
export const needsHuman = (tool: Pick<Tool, "steps">): boolean => tool.steps.some((s) => s.risk === "auth");

/** The main MCP endpoint (official tools of every site). */
export function mainMcpUrl(env: { PUBLIC_MCP_URL?: string; MCP_LIVE_URL?: string } = { PUBLIC_MCP_URL: process.env.PUBLIC_MCP_URL, MCP_LIVE_URL: process.env.MCP_LIVE_URL }): string {
  if (env.PUBLIC_MCP_URL) return env.PUBLIC_MCP_URL.replace(/\/+$/, "");
  return `${(env.MCP_LIVE_URL || "http://localhost:4100").replace(/\/+$/, "")}/mcp`;
}

/** Community tools an owner can still add: not adopted yet, and no official tool with the same task name. */
export function adoptable(community: HubListingView[], official: Pick<Tool, "name" | "status">[]): HubListingView[] {
  const taken = new Set(official.filter((t) => t.status === "approved").map((t) => t.name));
  return community.filter((l) => !l.adoptedAs && !taken.has(l.tool.name));
}
