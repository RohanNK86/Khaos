import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type Tool as McpTool } from "@modelcontextprotocol/sdk/types.js";
import { reusableValues, similarTools, type Run, type Tool, type ToolCallResult } from "@mcpify/contracts";
import type { ApiClient } from "./api-client.js";
import type { Catalog } from "./catalog.js";

const SUFFIX =
  "\n\nMCPify verified tool: every step is checked before and after it runs, with no screenshots. " +
  "If the result status is awaiting_confirmation or awaiting_user_input, do what the result's message says and then call mcpify_continue. " +
  "Never invent values the user did not give you. Set mcpify_dry_run=true to fill everything but send nothing.";

const FIXED: McpTool[] = [
  {
    name: "mcpify_continue",
    description: "Answer a paused MCPify run. For awaiting_confirmation pass approve=true only after the user clearly agreed (approve=false cancels). " +
      "If the step is sealed (need.seal = \"human\"), approve=true CANNOT submit it: only the person's own passkey on the seal page can (the result gives seal_url). " +
      "For awaiting_user_input pass the value the user gave you (e.g. the OTP).",
    inputSchema: { type: "object", properties: { run_id: { type: "string" }, approve: { type: "boolean" }, value: { type: "string" } }, required: ["run_id"] },
  },
  {
    name: "mcpify_get_run",
    description: "Get the current status of an MCPify run.",
    inputSchema: { type: "object", properties: { run_id: { type: "string" } }, required: ["run_id"] },
    annotations: { readOnlyHint: true },
  },
  {
    name: "mcpify_cancel",
    description: "Cancel an MCPify run. Nothing further is sent.",
    inputSchema: { type: "object", properties: { run_id: { type: "string" } }, required: ["run_id"] },
  },
  {
    name: "mcpify_verify_receipt",
    description: "Verify the cryptographic signature of an MCPify receipt (proof of what was submitted).",
    inputSchema: { type: "object", properties: { receipt_id: { type: "string" } }, required: ["receipt_id"] },
    annotations: { readOnlyHint: true },
  },
];

/** Low-level MCP server: tools/list from the API catalog, every call proxied to the API run endpoints. */
export function buildMcpServer(catalog: Catalog, api: ApiClient): Server {
  const server = new Server({ name: "mcpify", version: "0.1.0" }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      ...(await catalog.entries()).map(({ mcpName, tool, site, previewOnly, author }): McpTool => ({
        name: mcpName,
        title: `${tool.title} (${site.name})${author ? ` by @${author}` : ""}`,
        description: tool.description + (site.mode === "user_only" ? "\n\nThis is a third-party site: MCPify only runs it in dry-run mode." : "") + community(author, previewOnly) + SUFFIX,
        inputSchema: withDryRun(tool),
        annotations: { readOnlyHint: previewOnly === true || !tool.steps.some((s) => s.risk === "commit"), openWorldHint: true },
      })),
      ...FIXED,
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const args = (req.params.arguments ?? {}) as Record<string, unknown>;
    try {
      return reply(await call(req.params.name, args));
    } catch (e) {
      return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: (e as Error).message }) }] };
    }
  });

  const withTool = async (run: Run) => {
    const tool = await catalog.toolOf(run.toolId, run.toolVersion).catch(() => undefined);
    return suggest(result(run, tool), run, tool);
  };

  /** After a finished run: other forms that reuse the details the user just gave ("similar forms"). */
  async function suggest(res: ToolCallResult, run: Run, tool?: Tool): Promise<ToolCallResult> {
    if (!tool || (run.status !== "succeeded" && run.status !== "dry_run_complete")) return res;
    const entries = await catalog.entries().catch(() => []);
    const byId = new Map(entries.map((e) => [e.tool.id, e]));
    const known = Object.keys(reusableValues(tool, run.inputsRedacted, run.outputs));
    const suggestions = similarTools(tool, known, entries.map((e) => e.tool)).map((s) => ({
      tool: byId.get(s.toolId)!.mcpName, title: s.title, reuses: s.reuses, still_needed: s.stillNeeded,
    }));
    if (!suggestions.length) return res;
    const list = suggestions
      .map((s) => `${s.title} (tool ${s.tool}; reuses ${s.reuses.join(", ")}${s.still_needed.length ? `; still needs ${s.still_needed.join(", ")}` : "; nothing else needed"})`)
      .join("; ");
    return {
      ...res,
      suggestions,
      message: `${res.message} Similar forms the user may also want: ${list}. Offer them briefly; only start one if the user says yes, reusing the details they already gave.`,
    };
  }

  async function call(name: string, args: Record<string, unknown>): Promise<ToolCallResult | Record<string, unknown>> {
    switch (name) {
      case "mcpify_continue":
        return withTool(await api.continueRun(String(args.run_id), {
          approve: typeof args.approve === "boolean" ? args.approve : undefined,
          value: args.value === undefined ? undefined : String(args.value),
        }));
      case "mcpify_get_run":
        return withTool(await api.getRun(String(args.run_id)));
      case "mcpify_cancel":
        return withTool(await api.cancelRun(String(args.run_id)));
      case "mcpify_verify_receipt": {
        const receipt = await api.getReceipt(String(args.receipt_id));
        const valid = await api.verifyReceipt(receipt);
        return { receipt_id: receipt.id, valid, key_id: receipt.keyId, issued_at: receipt.issuedAt, outputs: receipt.outputs, summary: receipt.summary,
          message: valid ? "Signature is valid: this receipt was issued by MCPify and has not been changed." : "Signature is NOT valid." };
      }
    }
    const entry = await catalog.find(name);
    if (!entry) throw new Error(`unknown tool ${name}`);
    const { mcpify_dry_run, ...inputs } = args;
    // the API validates and coerces inputs ("Please fix the inputs: ...") and forces dry runs on user_only sites
    // the API also forces dry runs for unverified community tools
    const dryRun = mcpify_dry_run === true || entry.site.mode === "user_only" || entry.previewOnly === true;
    const run = await api.startRun({ toolId: entry.tool.id, inputs, mode: "owner", dryRun });
    return suggest(result(run, entry.tool), run, entry.tool);
  }

  return server;
}

function community(author?: string, previewOnly?: boolean): string {
  if (!author) return "";
  return previewOnly
    ? `\n\nCommunity tool by @${author} from the MCPify Hub, not verified yet: it only runs as a dry run (fills and checks every step, sends nothing). Tell the user they must press the final button themselves.`
    : `\n\nCommunity tool by @${author} from the MCPify Hub, verified by a maintainer.`;
}

function withDryRun(tool: Tool) {
  const schema = tool.inputSchema as { properties?: Record<string, unknown> } & Record<string, unknown>;
  return {
    ...schema,
    type: "object" as const,
    properties: { ...(schema.properties ?? {}), mcpify_dry_run: { type: "boolean", default: false, description: "Fill everything but stop before anything is sent." } },
  };
}

/** The dashboard page where the person seals a run (§19). */
export const sealUrlOf = (runId: string) => `${(process.env.DASHBOARD_URL || "http://localhost:3000").replace(/\/+$/, "")}/seal/${encodeURIComponent(runId)}`;

const reply = (r: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(r, null, 2) }] });

/** Turn a run into the ToolCallResult the agent sees (01-CONTRACTS §12). */
export function result(run: Run & { sealUrl?: string }, tool?: Tool): ToolCallResult {
  const intent = (id?: string) => tool?.steps.find((s) => s.id === id)?.intent ?? id ?? "";
  const base = { run_id: run.id, status: run.status };
  switch (run.status) {
    case "awaiting_confirmation":
      if (run.need?.kind === "confirmation" && run.need.seal === "human") {
        const seal_url = run.sealUrl ?? sealUrlOf(run.id);
        return { ...base, need: run.need, seal_url, message:
          `Ready to: ${intent(run.need.stepId)}. Read these details to the user. Submitting needs the person's own approval. ` +
          `Ask them to open ${seal_url} and approve with their fingerprint or face (check that the seal code there starts with ${run.need.digest?.slice(0, 8) ?? "the same characters"}). ` +
          `Then call mcpify_get_run. You cannot approve this step yourself; approve=false still cancels.` };
      }
      return { ...base, need: run.need, message:
        `Ready to: ${intent(run.need?.stepId)}. Read these details to the user and ask "Shall I go ahead?". ` +
        `Only if they clearly say yes, call mcpify_continue with approve=true; otherwise call it with approve=false.` };
    case "awaiting_user_input":
      return { ...base, need: run.need, message:
        `${run.need?.kind === "user_input" ? run.need.prompt : ""} Ask the user for it and call mcpify_continue with value=<what they said>. Never guess it.` };
    case "succeeded":
      return { ...base, outputs: run.outputs, receipt_id: run.receiptId, message:
        `Done. ${Object.entries(run.outputs).map(([k, v]) => `${k}: ${v}`).join(", ")}.` + (run.receiptId ? ` A signed receipt was issued (receipt_id ${run.receiptId}).` : "") };
    case "failed": {
      const err = run.trace.find((t) => t.status === "failed")?.error;
      return { ...base, error: err, message: `Stopped safely at the step "${intent(run.failedStepId)}". Nothing after this step was sent. Reason: ${err ?? "unknown"}` };
    }
    case "dry_run_complete": {
      const blocked = run.trace.find((t) => t.status === "blocked_dry_run");
      const filled = run.trace.filter((t) => t.status === "passed").length;
      return { ...base, outputs: run.outputs, message: `Dry run finished: ${filled} steps done and verified, then stopped before "${intent(blocked?.stepId)}". Nothing was sent.` };
    }
    case "stopped":
      return { ...base, message: "The run was cancelled. Nothing further was sent." };
    default:
      return { ...base, message: "Still running. Call mcpify_get_run in a few seconds." };
  }
}
