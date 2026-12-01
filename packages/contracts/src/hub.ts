/** MCPify Hub: community-built tools, stars, installs, credits (01-CONTRACTS §17). */
import { z } from "zod";
import { SiteSchema, ToolSchema, type Site, type Tool } from "./schemas.js";

/** Credit rules. Usage credits are computed from runs and paused while a tool's health check fails. */
export const HUB_CREDITS = {
  /** Tool published and its first health check passed. */
  published: 50,
  /** Each star from another signed-in user (removed again on unstar). */
  star: 5,
  /** Each successful run by anyone (health checks excluded), up to `runCap` per tool. */
  run: 1,
  runCap: 100,
  /** A maintainer verified the tool (full runs allowed). */
  verified: 100,
  /** Your fix to someone else's tool was accepted. */
  fixAccepted: 30,
  /** Default reward for fulfilling a site request. */
  request: 25,
  /** The asker accepted your answer. */
  answerAccepted: 15,
  /** Each star on your answer from another signed-in user (removed again on unstar). */
  answerStar: 2,
  /** A site owner added your tool to their website as an official tool (once per tool and site). */
  adopted: 75,
} as const;

/** A question needs at least this many votes (stars + "I need this too") to be up next for an AI explainer video. */
export const HUB_EXPLAINER_MIN_VOTES = 3;

export const HubUserSchema = z.object({
  id: z.string(),
  login: z.string(),
  name: z.string().optional(),
  avatarUrl: z.string().optional(),
  createdAt: z.string(),
});

export const HubHealthSchema = z.object({
  /** unchecked → checking → passing | failing | needs_input (a required input had no example value). */
  status: z.enum(["unchecked", "checking", "passing", "failing", "needs_input"]),
  checkedAt: z.string().optional(),
  runId: z.string().optional(),
  detail: z.string().optional(),
});

export const HubListingSchema = z.object({
  toolId: z.string(),
  author: z.string(),                       // login
  authorAvatarUrl: z.string().optional(),
  summary: z.string(),
  tags: z.array(z.string()),
  /** Dummy/public values used by health checks (never real personal data). */
  exampleInputs: z.record(z.string(), z.string()),
  /** Unverified tools only run as dry runs ("preview": fill and check, send nothing). */
  verified: z.boolean(),
  verifiedBy: z.string().optional(),
  requestId: z.string().optional(),
  health: HubHealthSchema,
  stars: z.number().int(),
  installs: z.number().int(),
  runs: z.number().int(),
  publishedAt: z.string(),
});

/** A listing joined with its tool and site, plus the caller's own state when signed in. */
export const HubListingViewSchema = HubListingSchema.extend({
  tool: ToolSchema,
  site: SiteSchema,
  starredByMe: z.boolean(),
  installedByMe: z.boolean(),
  /** Id of the official tool the site owner made from this one ("Add to my website", §22), if any. */
  adoptedAs: z.string().optional(),
});

export const HubFixSchema = z.object({
  id: z.string(),
  toolId: z.string(),                       // the listed tool being fixed
  draftToolId: z.string(),                  // the contributor's re-recorded draft
  author: z.string(),
  note: z.string(),
  status: z.enum(["open", "accepted", "rejected"]),
  createdAt: z.string(),
  decidedAt: z.string().optional(),
});

export const HubRequestSchema = z.object({
  id: z.string(),
  siteUrl: z.string(),
  title: z.string(),
  detail: z.string(),
  author: z.string(),
  reward: z.number().int(),
  status: z.enum(["open", "fulfilled"]),
  fulfilledBy: z.string().optional(),       // tool id
  createdAt: z.string(),
});

export const HubCreditSchema = z.object({
  amount: z.number().int(),
  reason: z.string(),
  toolId: z.string().optional(),
  at: z.string(),
});

export const HubLeaderSchema = z.object({
  login: z.string(),
  avatarUrl: z.string().optional(),
  credits: z.number().int(),
  tools: z.number().int(),
  stars: z.number().int(),
});

export const HubMeSchema = z.object({
  user: HubUserSchema,
  maintainer: z.boolean(),
  credits: z.number().int(),
  ledger: z.array(HubCreditSchema),
  /** Secret path segment of the personal MCP endpoint: `${MCP}/u/${mcpKey}/mcp`. */
  mcpKey: z.string(),
});

export const HubSessionSchema = z.object({ token: z.string(), user: HubUserSchema });
export const HubAuthConfigSchema = z.object({ github: z.boolean(), dev: z.boolean() });

/** One tool of a personal MCP endpoint (official tools + the user's installed Hub tools). */
export const HubMcpEntrySchema = z.object({
  mcpName: z.string(),
  tool: ToolSchema,
  site: SiteSchema,
  /** true → the MCP server and the API force dry runs. */
  previewOnly: z.boolean(),
  author: z.string().optional(),
});

export const PublishBodySchema = z.object({
  draftToolId: z.string().min(1),
  summary: z.string().min(1).max(500),
  tags: z.array(z.string().min(1).max(30)).max(8).default([]),
  exampleInputs: z.record(z.string(), z.string()).default({}),
  requestId: z.string().optional(),
});

// ── Q&A + AI explainers (01-CONTRACTS §19) ─────────────────────────────────
export const HubExplainerSceneSchema = z.object({
  title: z.string().min(1).max(80),
  /** Spoken (and captioned) text of the scene. */
  narration: z.string().min(1).max(600),
  bullets: z.array(z.string().min(1).max(120)).max(5),
});

/** How long a scene stays on screen in the explainer video: reading pace of its narration, 4–14 s. */
export function explainerSceneSeconds(scene: { narration: string; bullets: string[] }): number {
  const words = scene.narration.split(/\s+/).filter(Boolean).length + scene.bullets.join(" ").split(/\s+/).filter(Boolean).length * 0.3;
  return Math.round(Math.min(14, Math.max(4, words / 2.5 + 1.5)) * 10) / 10;
}

export const HubExplainerSchema = z.object({
  status: z.enum(["generating", "ready", "failed"]),
  /** "ai": script written by Claude from the question + answers; "template": built without a model. */
  scriptBy: z.enum(["ai", "template"]),
  scenes: z.array(HubExplainerSceneSchema),
  /** The recorded video (.webm) in the blob store: `GET /blobs/:id`. */
  videoBlobId: z.string().optional(),
  durationSec: z.number().optional(),
  requestedBy: z.string(),
  startedAt: z.string(),
  readyAt: z.string().optional(),
  error: z.string().optional(),
});

export const HubQuestionSchema = z.object({
  id: z.string(),
  /** "tutorial" = a request for a how-to; "question" = a normal question. */
  kind: z.enum(["question", "tutorial"]),
  title: z.string(),
  body: z.string(),
  author: z.string(),
  toolId: z.string().optional(),
  siteUrl: z.string().optional(),
  tags: z.array(z.string()),
  stars: z.number().int(),
  /** "I need this too" votes. */
  wants: z.number().int(),
  /** stars + wants: decides which question gets the next AI explainer. */
  votes: z.number().int(),
  answers: z.number().int(),
  acceptedAnswerId: z.string().optional(),
  starredByMe: z.boolean(),
  wantedByMe: z.boolean(),
  /** The most-voted question without an explainer (at least HUB_EXPLAINER_MIN_VOTES votes). */
  upNext: z.boolean(),
  explainer: HubExplainerSchema.optional(),
  createdAt: z.string(),
});

export const HubAnswerSchema = z.object({
  id: z.string(),
  questionId: z.string(),
  author: z.string(),
  body: z.string(),
  stars: z.number().int(),
  starredByMe: z.boolean(),
  accepted: z.boolean(),
  createdAt: z.string(),
});

export const HubThreadSchema = z.object({ question: HubQuestionSchema, answers: z.array(HubAnswerSchema) });

export const QuestionBodySchema = z.object({
  kind: z.enum(["question", "tutorial"]).default("question"),
  title: z.string().trim().min(8).max(160),
  body: z.string().trim().max(4000).default(""),
  toolId: z.string().min(1).optional(),
  siteUrl: z.string().url().optional(),
  tags: z.array(z.string().min(1).max(30)).max(5).default([]),
});

export const AnswerBodySchema = z.object({ body: z.string().trim().min(2).max(4000) });

export type HubUser = z.infer<typeof HubUserSchema>;
export type HubHealth = z.infer<typeof HubHealthSchema>;
export type HubListing = z.infer<typeof HubListingSchema>;
export type HubListingView = z.infer<typeof HubListingViewSchema>;
export type HubFix = z.infer<typeof HubFixSchema>;
export type HubRequest = z.infer<typeof HubRequestSchema>;
export type HubCredit = z.infer<typeof HubCreditSchema>;
export type HubLeader = z.infer<typeof HubLeaderSchema>;
export type HubMe = z.infer<typeof HubMeSchema>;
export type HubSession = z.infer<typeof HubSessionSchema>;
export type HubAuthConfig = z.infer<typeof HubAuthConfigSchema>;
export type HubMcpEntry = z.infer<typeof HubMcpEntrySchema>;
export type PublishBody = z.infer<typeof PublishBodySchema>;
export type HubExplainerScene = z.infer<typeof HubExplainerSceneSchema>;
export type HubExplainer = z.infer<typeof HubExplainerSchema>;
export type HubQuestion = z.infer<typeof HubQuestionSchema>;
export type HubAnswer = z.infer<typeof HubAnswerSchema>;
export type HubThread = z.infer<typeof HubThreadSchema>;
export type QuestionBody = z.infer<typeof QuestionBodySchema>;

/** MCP name of a community tool: `${slug}__${name}__${login}`, sanitised and cut to 64 chars so it never clashes with an official tool. */
export function hubMcpToolName(site: Pick<Site, "slug">, tool: Pick<Tool, "name">, login: string): string {
  const author = login.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 20);
  const head = `${site.slug}__${tool.name}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${head.slice(0, 64 - author.length - 2)}__${author}`;
}
