import { CascadeRunSchema, CascadeSchema, HubMcpEntrySchema, ReceiptSchema, RunSchema, SiteSchema, ToolSchema, type HubMcpEntry, type Receipt, type Run, type Site, type Tool } from "@mcpify/contracts";
import { z } from "zod";

export interface BlockedRequest {
  method: string;
  url: string;
  at: string;
}

/** Error from the MCPify API (its `{ error }` message is meant for people). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Typed client for apps/api (01-CONTRACTS §11). Every response is validated with the contract schemas. */
export class ApiClient {
  constructor(readonly baseUrl = process.env.API_URL ?? "http://localhost:4000") {}

  /** Called with every run an MCP tool call returns (`started` on a new run): feeds the live savings counter. */
  onRun?: (run: Run, started: boolean) => void;
  private track = async <R extends Run>(p: Promise<R>, started = false): Promise<R> => {
    const run = await p;
    this.onRun?.(run, started);
    return run;
  };

  sites = () => this.req("GET", "/sites", z.array(SiteSchema));
  /** Approved official tools (community Hub tools are only served on personal endpoints). */
  approvedTools = () => this.req("GET", "/tools?status=approved&scope=official", z.array(ToolSchema));
  /** A personal catalog: official tools + the user's installed Hub tools. */
  hubCatalog = (mcpKey: string): Promise<HubMcpEntry[]> => this.req("GET", `/hub/mcp/${enc(mcpKey)}`, z.array(HubMcpEntrySchema));
  toolVersion = (id: string, v: number) => this.req("GET", `/tools/${enc(id)}/versions/${v}`, ToolSchema);
  createTool = (draft: Record<string, unknown>) => this.req("POST", "/tools", ToolSchema, draft);
  approveTool = (id: string) => this.req("POST", `/tools/${enc(id)}/approve`, ToolSchema);

  startRun = (body: { toolId: string; inputs: Record<string, unknown>; mode: "owner"; dryRun: boolean }) => this.track(this.req("POST", "/runs", RunSchema, body), true);
  /** A refused approve=true on a sealed step returns the unchanged run plus `sealUrl` (§21). */
  continueRun = (id: string, answer: { approve?: boolean; value?: string }) => this.track(this.req("POST", `/runs/${enc(id)}/continue`, RunSchema.extend({ sealUrl: z.string().optional() }), answer));
  cancelRun = (id: string) => this.track(this.req("POST", `/runs/${enc(id)}/cancel`, RunSchema, {}));
  getRun = (id: string) => this.track(this.req("GET", `/runs/${enc(id)}`, RunSchema));
  listRuns = (limit = 20) => this.req("GET", `/runs?limit=${limit}`, z.array(RunSchema));
  blocked = (id: string): Promise<BlockedRequest[]> =>
    this.req("GET", `/runs/${enc(id)}/blocked`, z.array(z.object({ method: z.string(), url: z.string(), at: z.string() })));

  /** §21 autopilot. `details` are the person's own data: only sent to our API, never logged. */
  radar = (details: Record<string, string>) => this.req("POST", "/radar", RadarResultSchema, { details });
  matchCascade = (text: string) => this.req("POST", "/cascades/match", z.object({ cascade: CascadeSchema.optional(), confidence: z.number() }), { text });
  startCascade = (id: string, details: Record<string, string>, dryRun: boolean) => this.req("POST", `/cascades/${enc(id)}/start`, CascadeRunSchema, { details, dryRun });
  continueCascade = (id: string, details: Record<string, string>) => this.req("POST", `/cascades/runs/${enc(id)}/continue`, CascadeRunSchema, { details });
  cascadeRun = (id: string) => this.req("GET", `/cascades/runs/${enc(id)}`, CascadeRunSchema.extend({ runs: z.array(RunSchema) }));

  getReceipt = (id: string): Promise<Receipt> => this.req("GET", `/receipts/${enc(id)}`, ReceiptSchema);
  verifyChain = (receiptId: string) => this.req("GET", `/receipts/chain/verify?receiptId=${enc(receiptId)}`, z.object({ valid: z.boolean(), length: z.number(), position: z.number().optional(), brokenAt: z.string().optional(), tampered: z.string().optional() }));
  verifyReceipt = async (r: Receipt): Promise<boolean> => (await this.req("POST", "/receipts/verify", z.object({ valid: z.boolean() }), r)).valid;

  private async req<S extends z.ZodType>(method: "GET" | "POST", path: string, schema: S, body?: unknown): Promise<z.infer<S>> {
    let res: Response;
    try {
      res = await fetch(this.baseUrl + path, {
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      throw new ApiError(503, `MCPify API is not reachable at ${this.baseUrl} (${(e as Error).message}). Start it with pnpm --filter @mcpify/api dev`);
    }
    const data: unknown = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `API ${method} ${path} failed with ${res.status}`);
    return schema.parse(data);
  }
}

const enc = encodeURIComponent;

/** The parts of a RadarResult (@mcpify/autopilot) the agent reads. */
export const RadarResultSchema = z.object({
  unclaimedInr: z.number(),
  almostInr: z.number(),
  asOf: z.string(),
  items: z.array(z.object({
    toolName: z.string(), title: z.string(), verdict: z.string(), reasons: z.array(z.string()), missing: z.array(z.string()),
    gap: z.string().optional(), benefitInr: z.number().optional(), benefitLabel: z.string().optional(), demoData: z.boolean().optional(),
    listingOnly: z.boolean().optional(),
  }).passthrough()),
});

export type { Run, Site, Tool };
