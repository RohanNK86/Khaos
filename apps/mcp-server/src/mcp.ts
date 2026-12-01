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
      "If the step is sealed (need.seal = \"human\"), approve=true CANNOT submit it: only the person themselves can, with their passkey or seal password on the seal page (the result gives seal_url). Never ask the user for their seal password. " +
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
  {
    name: "mcpify_radar",
    description: "Entitlement Radar: which forms and schemes this person qualifies for, ranked by rupees a year (amounts are demo data; say so). " +
      "Pass details the user gave you, keyed by concept: name, date_of_birth (YYYY-MM-DD), gender, annual_income, category, course, institution, year_of_study. " +
      "Read the reasons out in plain words, mention near misses (verdict \"almost\") with their gap, and never invent missing details: ask the user.",
    inputSchema: { type: "object", properties: { details: { type: "object", additionalProperties: { type: "string" } } }, required: ["details"] },
    annotations: { readOnlyHint: true },
  },
  {
    name: "mcpify_life_event",
    description: "Start a life-event cascade from one sentence (e.g. \"I passed my Class 12\"): several forms in order, each prefilled from the details and the forms before it. " +
      "Every submission still needs the person's own seal. Pass the user's sentence as text and the details they gave you (same keys as mcpify_radar). " +
      "Never invent missing details: when the result lists missing ones, ask the user and call mcpify_cascade_status with them. dry_run=true fills everything and sends nothing.",
    inputSchema: { type: "object", properties: { text: { type: "string" }, details: { type: "object", additionalProperties: { type: "string" } }, dry_run: { type: "boolean", default: false } }, required: ["text"] },
  },
  {
    name: "mcpify_cascade_status",
    description: "Status of a life-event cascade. Pass details (only what the user said) to fill what the cascade is missing. " +
      "If the current form waits for a value (OTP, password) or a seal, answer that run as its result says.",
    inputSchema: { type: "object", properties: { cascade_run_id: { type: "string" }, details: { type: "object", additionalProperties: { type: "string" } } }, required: ["cascade_run_id"] },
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
      case "mcpify_radar":
        return radarReply(await api.radar(strings(args.details)));
      case "mcpify_life_event": {
        const m = await api.matchCascade(String(args.text ?? ""));
        if (!m.cascade) return { matched: false, message: "No life event matched that sentence. Ask the user what happened in other words, or use the form tools directly." };
        const c = await api.startCascade(m.cascade.id, strings(args.details), args.dry_run === true);
        return cascadeReply(c.id, m.cascade.title, m.cascade.steps);
      }
      case "mcpify_cascade_status": {
        const id = String(args.cascade_run_id);
        if (Object.keys(strings(args.details)).length) await api.continueCascade(id, strings(args.details));
        return cascadeReply(id);
      }
      case "mcpify_verify_receipt": {
        const receipt = await api.getReceipt(String(args.receipt_id));
        const valid = await api.verifyReceipt(receipt);
        const c = await api.verifyChain(receipt.id).catch(() => undefined);
        const chain = c ? { valid: c.valid, position: c.position } : undefined;
        return { receipt_id: receipt.id, valid, chain, key_id: receipt.keyId, issued_at: receipt.issuedAt, outputs: receipt.outputs, summary: receipt.summary,
          message: (valid ? "Signature is valid: this receipt was issued by MCPify and has not been changed." : "Signature is NOT valid.") +
            (chain ? (chain.valid ? ` The receipt chain is intact${chain.position ? ` (receipt ${chain.position} of ${c!.length})` : ""}: no earlier submission was edited or deleted.` : " The receipt chain is BROKEN: an earlier submission was edited or deleted.") : "") };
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

  /** A cascade run plus the current form's result, with one sentence the agent can act on. */
  async function cascadeReply(id: string, title?: string, steps?: { toolName: string; why: string }[]) {
    const { runs, ...cascade } = await api.cascadeRun(id);
    const current = runs.at(-1);
    const run = current ? await withTool(current) : undefined;
    const plan = steps ? ` Forms in order: ${steps.map((s, i) => `${i + 1}. ${s.toolName} (${s.why})`).join("; ")}.` : "";
    const missing = (cascade.missing ?? []).map((k) => k.replace(/^key:/, "").replaceAll("_", " "));
    const msg: Record<string, string> = {
      awaiting_input: missing.length
        ? `The next form needs: ${missing.join(", ")}. Ask the user (never invent them), then call mcpify_cascade_status with details.`
        : `The current form is waiting for a value. ${run?.message ?? ""}`,
      awaiting_seal: `The current form is ready to submit. ${run?.message ?? ""}`,
      running: "Still running. Call mcpify_cascade_status in a few seconds.",
      succeeded: "Every form in this life event is done.",
      failed: "A form stopped safely; earlier forms keep their receipts. Nothing after the failed step was sent.",
      cancelled: "The cascade was cancelled. Nothing further was sent.",
    };
    return { cascade_run: cascade, current_run: run, message: `${title ? `Life event: ${title}.` : ""}${plan} ${msg[cascade.status] ?? ""}`.trim() };
  }

  return server;
}

function strings(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined && x !== null && String(x).trim()).map(([k, x]) => [k, String(x)]));
}

/** The radar result plus one sentence the agent can read out. */
export function radarReply(r: Awaited<ReturnType<ApiClient["radar"]>>) {
  const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  const top = r.items.filter((i) => i.verdict === "eligible" || i.verdict === "almost").slice(0, 6)
    .map((i) => `${i.title}: ${i.verdict}${i.benefitInr ? ` (${rupees(i.benefitInr)} a year)` : ""}${i.gap ? `, ${i.gap}` : ""}${i.listingOnly ? ", no MCPify tool yet" : ""}`);
  return { ...r, message: `Unclaimed: ${rupees(r.unclaimedInr)} a year (demo data). ${top.join("; ")}. Read the reasons to the user; ask before starting any form.` };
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

/** The dashboard page where the person seals a run (§21). */
export const sealUrlOf = (runId: string) => `${(process.env.DASHBOARD_URL || "http://localhost:3000").replace(/\/+$/, "")}/seal/${encodeURIComponent(runId)}`;

/** Public link to the CAPTCHA picture of a waiting run (served by the dashboard, which proxies the API). */
export const needImageUrlOf = (runId: string) => `${(process.env.DASHBOARD_URL || "http://localhost:3000").replace(/\/+$/, "")}/api/runs/${encodeURIComponent(runId)}/need-image`;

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
          `Ask them to open ${seal_url} and approve with their fingerprint or face, or their seal password, on that page (check that the seal code there starts with ${run.need.digest?.slice(0, 8) ?? "the same characters"}). ` +
          `Then call mcpify_get_run. You cannot approve this step yourself; approve=false still cancels.` };
      }
      return { ...base, need: run.need, message:
        `Ready to: ${intent(run.need?.stepId)}. Read these details to the user and ask "Shall I go ahead?". ` +
        `Only if they clearly say yes, call mcpify_continue with approve=true; otherwise call it with approve=false.` };
    case "awaiting_user_input": {
      const image_url = run.need?.kind === "user_input" && run.need.image ? needImageUrlOf(run.id) : undefined;
      return { ...base, need: run.need, ...(image_url ? { image_url } : {}), message:
        `${run.need?.kind === "user_input" ? run.need.prompt : ""} ` +
        (image_url ? `Show the user the picture at image_url (it is the CAPTCHA on the page) and ask them to type the characters. ` : "") +
        `Ask the user for it and call mcpify_continue with value=<what they said>. Never guess it.` };
    }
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
