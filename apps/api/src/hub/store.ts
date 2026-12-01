import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { HubExplainer, HubHealth, HubUser } from "@mcpify/contracts";
import type { Db } from "../db/client.js";
import { hubAnswers, hubCredits, hubFixes, hubInstalls, hubListings, hubQuestions, hubRequests, hubSessions, hubStars, hubUsers, hubVotes, runs } from "../db/schema.js";

export type UserRow = typeof hubUsers.$inferSelect;
export type ListingRow = typeof hubListings.$inferSelect;
export type FixRow = typeof hubFixes.$inferSelect;
export type RequestRow = typeof hubRequests.$inferSelect;
export type CreditRow = typeof hubCredits.$inferSelect;
export type QuestionRow = typeof hubQuestions.$inferSelect;
export type AnswerRow = typeof hubAnswers.$inferSelect;
export type VoteKind = "star" | "want";

/** Runs that count as "used successfully". */
const USED = ["succeeded", "dry_run_complete"];

const newKey = () => randomBytes(18).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const iso = (s: string) => new Date(s).toISOString();

export function publicUser(u: UserRow): HubUser {
  return { id: u.id, login: u.login, createdAt: iso(u.createdAt), ...(u.name ? { name: u.name } : {}), ...(u.avatarUrl ? { avatarUrl: u.avatarUrl } : {}) };
}

/** All Hub database access (users, sessions, listings, stars, installs, fixes, requests, credits). */
export class HubStore {
  constructor(readonly db: Db) {}

  // ── users + sessions ───────────────────────────────────────────────────────
  async userById(id: string): Promise<UserRow | undefined> {
    return (await this.db.select().from(hubUsers).where(eq(hubUsers.id, id)))[0];
  }

  async usersByIds(ids: string[]): Promise<Map<string, UserRow>> {
    if (!ids.length) return new Map();
    const rows = await this.db.select().from(hubUsers).where(inArray(hubUsers.id, [...new Set(ids)]));
    return new Map(rows.map((u) => [u.id, u]));
  }

  async userByMcpKey(key: string): Promise<UserRow | undefined> {
    return (await this.db.select().from(hubUsers).where(eq(hubUsers.mcpKey, key)))[0];
  }

  /** GitHub sign-in: match by GitHub id, else claim a local account with the same login, else create. */
  async upsertGithubUser(gh: { githubId: string; login: string; name?: string; avatarUrl?: string }): Promise<UserRow> {
    const byGithub = (await this.db.select().from(hubUsers).where(eq(hubUsers.githubId, gh.githubId)))[0];
    const byLogin = byGithub ?? (await this.db.select().from(hubUsers).where(eq(hubUsers.login, gh.login)))[0];
    const fields = { githubId: gh.githubId, login: gh.login, name: gh.name ?? null, avatarUrl: gh.avatarUrl ?? null };
    if (byLogin) {
      const [row] = await this.db.update(hubUsers).set(fields).where(eq(hubUsers.id, byLogin.id)).returning();
      return row!;
    }
    const [row] = await this.db.insert(hubUsers).values({ id: randomUUID(), mcpKey: newKey(), ...fields }).returning();
    return row!;
  }

  /** Local sign-in (only when GitHub is not configured): account by login. */
  async upsertLocalUser(login: string): Promise<UserRow> {
    const existing = (await this.db.select().from(hubUsers).where(eq(hubUsers.login, login)))[0];
    if (existing) return existing;
    const [row] = await this.db.insert(hubUsers).values({ id: randomUUID(), login, mcpKey: newKey() }).returning();
    return row!;
  }

  async rotateMcpKey(userId: string): Promise<string> {
    const key = newKey();
    await this.db.update(hubUsers).set({ mcpKey: key }).where(eq(hubUsers.id, userId));
    return key;
  }

  async createSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.db.insert(hubSessions).values({ tokenHash: hashToken(token), userId });
    return token;
  }

  async userByToken(token: string): Promise<UserRow | undefined> {
    const s = (await this.db.select().from(hubSessions).where(eq(hubSessions.tokenHash, hashToken(token))))[0];
    return s ? this.userById(s.userId) : undefined;
  }

  async deleteSession(token: string): Promise<void> {
    await this.db.delete(hubSessions).where(eq(hubSessions.tokenHash, hashToken(token)));
  }

  // ── listings ───────────────────────────────────────────────────────────────
  async insertListing(row: Omit<ListingRow, "publishedAt" | "checkRunIds" | "verified" | "verifiedBy">): Promise<void> {
    await this.db.insert(hubListings).values(row);
  }

  async listing(toolId: string): Promise<ListingRow | undefined> {
    return (await this.db.select().from(hubListings).where(eq(hubListings.toolId, toolId)))[0];
  }

  async listings(): Promise<ListingRow[]> {
    return this.db.select().from(hubListings).orderBy(desc(hubListings.publishedAt));
  }

  async setHealth(toolId: string, health: HubHealth, checkRunId?: string): Promise<void> {
    await this.db
      .update(hubListings)
      .set({ health, ...(checkRunId ? { checkRunIds: sql`${hubListings.checkRunIds} || ${JSON.stringify([checkRunId])}::jsonb` } : {}) })
      .where(eq(hubListings.toolId, toolId));
  }

  async setVerified(toolId: string, by: string): Promise<void> {
    await this.db.update(hubListings).set({ verified: true, verifiedBy: by }).where(eq(hubListings.toolId, toolId));
  }

  // ── stars + installs ───────────────────────────────────────────────────────
  async setStar(userId: string, toolId: string, on: boolean): Promise<void> {
    if (on) await this.db.insert(hubStars).values({ userId, toolId }).onConflictDoNothing();
    else await this.db.delete(hubStars).where(and(eq(hubStars.userId, userId), eq(hubStars.toolId, toolId)));
  }

  async setInstall(userId: string, toolId: string, on: boolean): Promise<void> {
    if (on) await this.db.insert(hubInstalls).values({ userId, toolId }).onConflictDoNothing();
    else await this.db.delete(hubInstalls).where(and(eq(hubInstalls.userId, userId), eq(hubInstalls.toolId, toolId)));
  }

  async starCounts(): Promise<Map<string, number>> {
    return counts(await this.db.select({ k: hubStars.toolId, n: sql<number>`count(*)::int` }).from(hubStars).groupBy(hubStars.toolId));
  }

  async installCounts(): Promise<Map<string, number>> {
    return counts(await this.db.select({ k: hubInstalls.toolId, n: sql<number>`count(*)::int` }).from(hubInstalls).groupBy(hubInstalls.toolId));
  }

  async starredBy(userId: string): Promise<Set<string>> {
    return new Set((await this.db.select().from(hubStars).where(eq(hubStars.userId, userId))).map((r) => r.toolId));
  }

  async installedBy(userId: string): Promise<Set<string>> {
    return new Set((await this.db.select().from(hubInstalls).where(eq(hubInstalls.userId, userId))).map((r) => r.toolId));
  }

  /** Successful runs per listed tool, health-check runs excluded. */
  async usageCounts(listed: ListingRow[]): Promise<Map<string, number>> {
    if (!listed.length) return new Map();
    const rows = await this.db
      .select({ id: runs.id, toolId: runs.toolId })
      .from(runs)
      .where(and(inArray(runs.toolId, listed.map((l) => l.toolId)), inArray(runs.status, USED)));
    const checks = new Set(listed.flatMap((l) => l.checkRunIds));
    const out = new Map<string, number>();
    for (const r of rows) if (!checks.has(r.id)) out.set(r.toolId, (out.get(r.toolId) ?? 0) + 1);
    return out;
  }

  // ── fixes ──────────────────────────────────────────────────────────────────
  async insertFix(row: Omit<FixRow, "createdAt" | "decidedAt">): Promise<FixRow> {
    const [r] = await this.db.insert(hubFixes).values(row).returning();
    return r!;
  }

  async fix(id: string): Promise<FixRow | undefined> {
    return (await this.db.select().from(hubFixes).where(eq(hubFixes.id, id)))[0];
  }

  async fixesOf(toolId: string): Promise<FixRow[]> {
    return this.db.select().from(hubFixes).where(eq(hubFixes.toolId, toolId)).orderBy(desc(hubFixes.createdAt));
  }

  async decideFix(id: string, status: "accepted" | "rejected"): Promise<FixRow> {
    const [r] = await this.db.update(hubFixes).set({ status, decidedAt: new Date().toISOString() }).where(eq(hubFixes.id, id)).returning();
    return r!;
  }

  // ── requests ───────────────────────────────────────────────────────────────
  async insertRequest(row: Omit<RequestRow, "createdAt" | "status" | "fulfilledBy">): Promise<RequestRow> {
    const [r] = await this.db.insert(hubRequests).values({ ...row, status: "open" }).returning();
    return r!;
  }

  async request(id: string): Promise<RequestRow | undefined> {
    return (await this.db.select().from(hubRequests).where(eq(hubRequests.id, id)))[0];
  }

  async requests(): Promise<RequestRow[]> {
    // "open" sorts after "fulfilled", so descending puts open requests first
    return this.db.select().from(hubRequests).orderBy(desc(hubRequests.status), desc(hubRequests.createdAt));
  }

  async fulfilRequest(id: string, toolId: string): Promise<void> {
    await this.db.update(hubRequests).set({ status: "fulfilled", fulfilledBy: toolId }).where(eq(hubRequests.id, id));
  }

  // ── questions, answers, votes ──────────────────────────────────────────────
  async insertQuestion(row: Omit<QuestionRow, "createdAt" | "acceptedAnswerId" | "explainer">): Promise<QuestionRow> {
    const [r] = await this.db.insert(hubQuestions).values(row).returning();
    return r!;
  }

  async question(id: string): Promise<QuestionRow | undefined> {
    return (await this.db.select().from(hubQuestions).where(eq(hubQuestions.id, id)))[0];
  }

  async questions(): Promise<QuestionRow[]> {
    return this.db.select().from(hubQuestions).orderBy(desc(hubQuestions.createdAt));
  }

  async setAccepted(questionId: string, answerId: string | null): Promise<void> {
    await this.db.update(hubQuestions).set({ acceptedAnswerId: answerId }).where(eq(hubQuestions.id, questionId));
  }

  async setExplainer(questionId: string, explainer: HubExplainer): Promise<void> {
    await this.db.update(hubQuestions).set({ explainer }).where(eq(hubQuestions.id, questionId));
  }

  async insertAnswer(row: Omit<AnswerRow, "createdAt">): Promise<AnswerRow> {
    const [r] = await this.db.insert(hubAnswers).values(row).returning();
    return r!;
  }

  async answer(id: string): Promise<AnswerRow | undefined> {
    return (await this.db.select().from(hubAnswers).where(eq(hubAnswers.id, id)))[0];
  }

  async answersOf(questionId: string): Promise<AnswerRow[]> {
    return this.db.select().from(hubAnswers).where(eq(hubAnswers.questionId, questionId)).orderBy(hubAnswers.createdAt);
  }

  async answerCounts(): Promise<Map<string, number>> {
    return counts(await this.db.select({ k: hubAnswers.questionId, n: sql<number>`count(*)::int` }).from(hubAnswers).groupBy(hubAnswers.questionId));
  }

  async setVote(userId: string, targetId: string, kind: VoteKind, on: boolean): Promise<void> {
    if (on) await this.db.insert(hubVotes).values({ userId, targetId, kind }).onConflictDoNothing();
    else await this.db.delete(hubVotes).where(and(eq(hubVotes.userId, userId), eq(hubVotes.targetId, targetId), eq(hubVotes.kind, kind)));
  }

  async voteCounts(kind: VoteKind): Promise<Map<string, number>> {
    return counts(await this.db.select({ k: hubVotes.targetId, n: sql<number>`count(*)::int` }).from(hubVotes).where(eq(hubVotes.kind, kind)).groupBy(hubVotes.targetId));
  }

  async votedBy(userId: string, kind: VoteKind): Promise<Set<string>> {
    const rows = await this.db.select().from(hubVotes).where(and(eq(hubVotes.userId, userId), eq(hubVotes.kind, kind)));
    return new Set(rows.map((r) => r.targetId));
  }

  // ── credits ────────────────────────────────────────────────────────────────
  /** Idempotent: the same key never pays twice. */
  async award(key: string, userId: string, amount: number, reason: string, toolId?: string): Promise<void> {
    await this.db.insert(hubCredits).values({ key, userId, amount, reason, toolId: toolId ?? null }).onConflictDoNothing();
  }

  async revoke(key: string): Promise<void> {
    await this.db.delete(hubCredits).where(eq(hubCredits.key, key));
  }

  async ledger(userId: string): Promise<CreditRow[]> {
    return this.db.select().from(hubCredits).where(eq(hubCredits.userId, userId)).orderBy(desc(hubCredits.at));
  }

  async allCredits(): Promise<CreditRow[]> {
    return this.db.select().from(hubCredits);
  }
}

function counts(rows: { k: string; n: number }[]): Map<string, number> {
  return new Map(rows.map((r) => [r.k, r.n]));
}
