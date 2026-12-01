import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import type { HubExplainer, HubHealth, Recording, RepairProposal, Receipt, Run, Tool } from "@mcpify/contracts";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const sites = pgTable("sites", {
  id: text("id").primaryKey(),
  origin: text("origin").notNull().unique(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  mode: text("mode").$type<"owner" | "user_only">().notNull(),
});

/** One row per (tool id, version). "Latest" = the highest version of an id. */
export const tools = pgTable(
  "tools",
  {
    id: text("id").notNull(),
    version: integer("version").notNull(),
    siteId: text("site_id").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull(),
    json: jsonb("json").$type<Tool>().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.id, t.version] }), index("tools_site_idx").on(t.siteId)],
);

export const recordings = pgTable("recordings", {
  id: text("id").primaryKey(),
  siteOrigin: text("site_origin").notNull(),
  json: jsonb("json").$type<Recording>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const runs = pgTable(
  "runs",
  {
    id: text("id").primaryKey(),
    toolId: text("tool_id").notNull(),
    status: text("status").notNull(),
    startedAt: ts("started_at").notNull(),
    json: jsonb("json").$type<Run>().notNull(),
  },
  (t) => [index("runs_tool_idx").on(t.toolId, t.startedAt)],
);

export const receipts = pgTable("receipts", {
  id: text("id").primaryKey(),
  runId: text("run_id").notNull().unique(),
  json: jsonb("json").$type<Receipt>().notNull(),
});

export const repairs = pgTable("repairs", {
  id: text("id").primaryKey(),
  toolId: text("tool_id").notNull(),
  status: text("status").notNull(),
  createdAt: ts("created_at").notNull(),
  json: jsonb("json").$type<RepairProposal>().notNull(),
});

export const auditEvents = pgTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    at: ts("at").notNull(),
    siteId: text("site_id").notNull(),
    toolId: text("tool_id"),
    runId: text("run_id"),
    actor: text("actor").$type<"agent" | "user" | "owner" | "system">().notNull(),
    action: text("action").notNull(),
    detail: text("detail"),
  },
  (t) => [index("audit_site_idx").on(t.siteId, t.at)],
);

// ── MCPify Hub (01-CONTRACTS §17) ─────────────────────────────────────────────
export const hubUsers = pgTable("hub_users", {
  id: text("id").primaryKey(),
  githubId: text("github_id").unique(),
  login: text("login").notNull().unique(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  /** Secret path segment of the personal MCP endpoint. */
  mcpKey: text("mcp_key").notNull().unique(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Session tokens are stored as SHA-256 hashes only. */
export const hubSessions = pgTable("hub_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const hubListings = pgTable("hub_listings", {
  toolId: text("tool_id").primaryKey(),
  authorId: text("author_id").notNull(),
  summary: text("summary").notNull(),
  tags: jsonb("tags").$type<string[]>().notNull(),
  exampleInputs: jsonb("example_inputs").$type<Record<string, string>>().notNull(),
  verified: boolean("verified").notNull().default(false),
  verifiedBy: text("verified_by"),
  requestId: text("request_id"),
  health: jsonb("health").$type<HubHealth>().notNull(),
  /** Run ids of health checks (not counted as usage). */
  checkRunIds: jsonb("check_run_ids").$type<string[]>().notNull().default([]),
  publishedAt: ts("published_at").notNull().defaultNow(),
});

export const hubStars = pgTable("hub_stars", { userId: text("user_id").notNull(), toolId: text("tool_id").notNull() }, (t) => [primaryKey({ columns: [t.userId, t.toolId] })]);

export const hubInstalls = pgTable("hub_installs", { userId: text("user_id").notNull(), toolId: text("tool_id").notNull() }, (t) => [primaryKey({ columns: [t.userId, t.toolId] })]);

export const hubFixes = pgTable("hub_fixes", {
  id: text("id").primaryKey(),
  toolId: text("tool_id").notNull(),
  draftToolId: text("draft_tool_id").notNull(),
  authorId: text("author_id").notNull(),
  note: text("note").notNull(),
  status: text("status").$type<"open" | "accepted" | "rejected">().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  decidedAt: ts("decided_at"),
});

export const hubRequests = pgTable("hub_requests", {
  id: text("id").primaryKey(),
  siteUrl: text("site_url").notNull(),
  title: text("title").notNull(),
  detail: text("detail").notNull(),
  authorId: text("author_id").notNull(),
  reward: integer("reward").notNull(),
  status: text("status").$type<"open" | "fulfilled">().notNull(),
  fulfilledBy: text("fulfilled_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Credit ledger. `key` makes every award idempotent (e.g. "star:<user>:<tool>"). Usage credits are computed, not stored. */
export const hubCredits = pgTable(
  "hub_credits",
  {
    key: text("key").primaryKey(),
    userId: text("user_id").notNull(),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    toolId: text("tool_id"),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [index("hub_credits_user_idx").on(t.userId)],
);

// ── Human Seal (01-CONTRACTS §21): WebAuthn passkeys that may approve sealed commit steps ──
export const sealCredentials = pgTable("seal_credentials", {
  id: text("id").primaryKey(),
  user: text("user").notNull(),
  /** base64url credential id (as the browser reports it). */
  credentialId: text("credential_id").notNull().unique(),
  /** base64url COSE public key. Never a secret: only public keys are stored. */
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull().default(0),
  transports: jsonb("transports").$type<string[]>().notNull().default([]),
  createdAt: ts("created_at").notNull().defaultNow(),
});
/** The seal password (one per user): only a salted scrypt hash, never the password. */
export const sealPasswords = pgTable("seal_passwords", {
  user: text("user").primaryKey(),
  /** "scrypt$N$r$p$<salt b64>$<hash b64>" */
  hash: text("hash").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
// ── Hub Q&A + AI explainers (01-CONTRACTS §19) ──────────────────────────────
export const hubQuestions = pgTable("hub_questions", {
  id: text("id").primaryKey(),
  kind: text("kind").$type<"question" | "tutorial">().notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  authorId: text("author_id").notNull(),
  toolId: text("tool_id"),
  siteUrl: text("site_url"),
  tags: jsonb("tags").$type<string[]>().notNull(),
  acceptedAnswerId: text("accepted_answer_id"),
  explainer: jsonb("explainer").$type<HubExplainer>(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const hubAnswers = pgTable(
  "hub_answers",
  {
    id: text("id").primaryKey(),
    questionId: text("question_id").notNull(),
    authorId: text("author_id").notNull(),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("hub_answers_question_idx").on(t.questionId)],
);

/** Votes on questions ("star", "want" = I need this too) and answers ("star"). */
export const hubVotes = pgTable(
  "hub_votes",
  { userId: text("user_id").notNull(), targetId: text("target_id").notNull(), kind: text("kind").$type<"star" | "want">().notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.targetId, t.kind] }), index("hub_votes_target_idx").on(t.targetId)],
);
