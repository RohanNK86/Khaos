import { randomUUID } from "node:crypto";
import {
  HUB_CREDITS,
  HUB_EXPLAINER_MIN_VOTES,
  type HubAnswer,
  type HubExplainer,
  type HubQuestion,
  type HubThread,
  type QuestionBody,
  type Tool,
} from "@mcpify/contracts";
import type { BlobStore } from "@mcpify/storage";
import { HttpError, found } from "../http.js";
import type { Store } from "../store.js";
import { isMaintainer } from "./auth.js";
import { explainerScript, recordExplainer } from "./explainer.js";
import type { AnswerRow, HubStore, QuestionRow, UserRow, VoteKind } from "./store.js";

export interface QuestionQuery {
  q?: string;
  sort?: "top" | "new" | "unanswered";
  kind?: "question" | "tutorial";
  toolId?: string;
}

const iso = (s: string) => new Date(s).toISOString();

/** Hub Q&A: questions and tutorial requests, answers, stars, "I need this too", and AI explainer videos for the most wanted. */
export class QaService {
  /** Explainers open a browser each, so they are recorded one at a time. */
  private queue: Promise<unknown> = Promise.resolve();
  /** Completion of each explainer started by this process (tests wait on it). */
  readonly pending = new Map<string, Promise<void>>();

  constructor(
    private store: Store,
    private hub: HubStore,
    private blobs: BlobStore,
    /** Scene length factor for recordings (tests use a small value). */
    private explainerSpeed = 1,
  ) {}

  // ── reading ────────────────────────────────────────────────────────────────
  async list(viewer: UserRow | undefined, query: QuestionQuery = {}): Promise<HubQuestion[]> {
    const all = await this.views(await this.hub.questions(), viewer);
    const q = query.q?.trim().toLowerCase();
    const out = all.filter(
      (x) =>
        (!q || [x.title, x.body, x.author, ...x.tags].some((s) => s.toLowerCase().includes(q))) &&
        (!query.kind || x.kind === query.kind) &&
        (!query.toolId || x.toolId === query.toolId) &&
        (query.sort !== "unanswered" || x.answers === 0),
    );
    if (query.sort === "new") return out;
    return out.sort((a, b) => Number(b.upNext) - Number(a.upNext) || b.votes - a.votes || b.createdAt.localeCompare(a.createdAt));
  }

  async thread(viewer: UserRow | undefined, id: string): Promise<HubThread> {
    const all = await this.views(await this.hub.questions(), viewer);
    const question = found(all.find((x) => x.id === id), `question ${id}`);
    return { question, answers: await this.answersOf(question, viewer) };
  }

  /** Views of all questions; `upNext` needs every question's votes, so this always loads them all. */
  private async views(rows: QuestionRow[], viewer?: UserRow): Promise<HubQuestion[]> {
    const [stars, wants, answers, users, starred, wanted] = await Promise.all([
      this.hub.voteCounts("star"),
      this.hub.voteCounts("want"),
      this.hub.answerCounts(),
      this.hub.usersByIds(rows.map((r) => r.authorId)),
      viewer ? this.hub.votedBy(viewer.id, "star") : new Set<string>(),
      viewer ? this.hub.votedBy(viewer.id, "want") : new Set<string>(),
    ]);
    const views: HubQuestion[] = rows.map((r) => {
      const s = stars.get(r.id) ?? 0;
      const w = wants.get(r.id) ?? 0;
      return {
        id: r.id, kind: r.kind, title: r.title, body: r.body, author: users.get(r.authorId)?.login ?? "unknown",
        ...(r.toolId ? { toolId: r.toolId } : {}),
        ...(r.siteUrl ? { siteUrl: r.siteUrl } : {}),
        tags: r.tags, stars: s, wants: w, votes: s + w, answers: answers.get(r.id) ?? 0,
        ...(r.acceptedAnswerId ? { acceptedAnswerId: r.acceptedAnswerId } : {}),
        starredByMe: starred.has(r.id), wantedByMe: wanted.has(r.id), upNext: false,
        ...(r.explainer ? { explainer: r.explainer } : {}),
        createdAt: iso(r.createdAt),
      };
    });
    const next = nextForExplainer(views);
    if (next) next.upNext = true;
    return views;
  }

  private async answersOf(q: HubQuestion, viewer?: UserRow): Promise<HubAnswer[]> {
    const rows = await this.hub.answersOf(q.id);
    const [stars, users, starred] = await Promise.all([
      this.hub.voteCounts("star"),
      this.hub.usersByIds(rows.map((r) => r.authorId)),
      viewer ? this.hub.votedBy(viewer.id, "star") : new Set<string>(),
    ]);
    const out = rows.map((r) => answerOf(r, users.get(r.authorId)?.login ?? "unknown", stars.get(r.id) ?? 0, starred.has(r.id), q.acceptedAnswerId === r.id));
    // accepted first, then most starred, then oldest
    return out.sort((a, b) => Number(b.accepted) - Number(a.accepted) || b.stars - a.stars || a.createdAt.localeCompare(b.createdAt));
  }

  // ── writing ────────────────────────────────────────────────────────────────
  async ask(viewer: UserRow, body: QuestionBody): Promise<HubThread> {
    if (body.toolId) found(await this.store.latestTool(body.toolId), `tool ${body.toolId}`);
    const row = await this.hub.insertQuestion({
      id: randomUUID(), kind: body.kind, title: body.title, body: body.body, authorId: viewer.id,
      toolId: body.toolId ?? null, siteUrl: body.siteUrl ?? null, tags: body.tags.map((t) => t.toLowerCase()),
    });
    return this.thread(viewer, row.id);
  }

  async answer(viewer: UserRow, questionId: string, body: string): Promise<HubThread> {
    found(await this.hub.question(questionId), `question ${questionId}`);
    await this.hub.insertAnswer({ id: randomUUID(), questionId, authorId: viewer.id, body });
    return this.thread(viewer, questionId);
  }

  /** Star a question or say "I need this too". Not on your own question. */
  async voteQuestion(viewer: UserRow, questionId: string, kind: VoteKind, on: boolean): Promise<HubThread> {
    const q = found(await this.hub.question(questionId), `question ${questionId}`);
    if (q.authorId === viewer.id) throw new HttpError(400, "you cannot vote on your own question");
    await this.hub.setVote(viewer.id, questionId, kind, on);
    return this.thread(viewer, questionId);
  }

  /** Star an answer (pays its author while the star stays). Not your own answer. */
  async starAnswer(viewer: UserRow, answerId: string, on: boolean): Promise<HubThread> {
    const a = found(await this.hub.answer(answerId), `answer ${answerId}`);
    if (a.authorId === viewer.id) throw new HttpError(400, "you cannot star your own answer");
    await this.hub.setVote(viewer.id, answerId, "star", on);
    const key = `astar:${viewer.id}:${answerId}`;
    if (on) await this.hub.award(key, a.authorId, HUB_CREDITS.answerStar, `Star on your answer from ${viewer.login}`);
    else await this.hub.revoke(key);
    return this.thread(viewer, a.questionId);
  }

  /** The asker (or a maintainer) accepts one answer; accepting another moves the credits. */
  async accept(viewer: UserRow, answerId: string): Promise<HubThread> {
    const a = found(await this.hub.answer(answerId), `answer ${answerId}`);
    const q = found(await this.hub.question(a.questionId), `question ${a.questionId}`);
    if (q.authorId !== viewer.id && !isMaintainer(viewer)) throw new HttpError(403, "only the person who asked (or a maintainer) can accept an answer");
    if (q.acceptedAnswerId) await this.hub.revoke(`accept:${q.acceptedAnswerId}`);
    await this.hub.setAccepted(q.id, a.id);
    if (a.authorId !== q.authorId) await this.hub.award(`accept:${a.id}`, a.authorId, HUB_CREDITS.answerAccepted, `Your answer to "${q.title}" was accepted`);
    return this.thread(viewer, q.id);
  }

  // ── AI explainers ──────────────────────────────────────────────────────────
  /** A maintainer starts the explainer video for a question (normally the one that is up next). Runs in the background. */
  async generateExplainer(viewer: UserRow, questionId: string): Promise<HubThread> {
    if (!isMaintainer(viewer)) throw new HttpError(403, "only Hub maintainers can generate explainer videos");
    const thread = await this.thread(viewer, questionId);
    const { question } = thread;
    if (question.explainer?.status === "generating") throw new HttpError(409, "the explainer for this question is already being made");
    const tool = question.toolId ? await this.store.latestTool(question.toolId) : undefined;
    if (!thread.answers.length && !tool) throw new HttpError(409, "an explainer needs at least one answer or a linked tool to explain");
    const started: HubExplainer = { status: "generating", scriptBy: "template", scenes: [], requestedBy: viewer.login, startedAt: new Date().toISOString() };
    await this.hub.setExplainer(questionId, started);
    const job = this.queue.then(() => this.make(question, thread.answers, tool, started));
    this.queue = job.catch(() => undefined);
    this.pending.set(questionId, job);
    return this.thread(viewer, questionId);
  }

  private async make(q: HubQuestion, answers: HubAnswer[], tool: Tool | undefined, started: HubExplainer): Promise<void> {
    let scenes: HubExplainer["scenes"] = [];
    let by: HubExplainer["scriptBy"] = "template";
    try {
      ({ scenes, by } = await explainerScript({ kind: q.kind, title: q.title, body: q.body, answers: answers.map((a) => ({ author: a.author, body: a.body })), tool }));
      const { video, durationSec } = await recordExplainer(q.title, scenes, this.explainerSpeed);
      const videoBlobId = await this.blobs.put(video, "video/webm");
      await this.hub.setExplainer(q.id, { ...started, status: "ready", scriptBy: by, scenes, videoBlobId, durationSec, readyAt: new Date().toISOString() });
    } catch (e) {
      await this.hub.setExplainer(q.id, { ...started, status: "failed", scriptBy: by, scenes, error: (e as Error).message.slice(0, 300) });
    }
  }
}

/** The most-voted question with at least HUB_EXPLAINER_MIN_VOTES votes and no finished or running explainer (oldest wins ties). */
export function nextForExplainer<T extends Pick<HubQuestion, "votes" | "createdAt" | "explainer">>(qs: T[]): T | undefined {
  return qs
    .filter((q) => q.votes >= HUB_EXPLAINER_MIN_VOTES && q.explainer?.status !== "ready" && q.explainer?.status !== "generating")
    .sort((a, b) => b.votes - a.votes || a.createdAt.localeCompare(b.createdAt))[0];
}

function answerOf(r: AnswerRow, author: string, stars: number, starredByMe: boolean, accepted: boolean): HubAnswer {
  return { id: r.id, questionId: r.questionId, author, body: r.body, stars, starredByMe, accepted, createdAt: iso(r.createdAt) };
}
