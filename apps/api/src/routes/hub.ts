import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AdoptBodySchema, AnswerBodySchema, PublishBodySchema, QuestionBodySchema, type HubMe, type HubSession } from "@mcpify/contracts";
import type { Ctx } from "../context.js";
import { HttpError, IdParams, parse } from "../http.js";
import { LOGIN_RE, OneTimeCodes, authConfig, githubAuthorizeUrl, githubProfile, hubEnv, isMaintainer, mustViewer, tokenOf, viewerOf } from "../hub/auth.js";
import { publicUser } from "../hub/store.js";

const ListQuery = z.object({ q: z.string().optional(), sort: z.enum(["stars", "new", "runs"]).optional(), author: z.string().optional() });
const OnBody = z.object({ on: z.boolean().default(true) });
const FixBody = z.object({ draftToolId: z.string().min(1), note: z.string().min(1).max(1000) });
const DecideBody = z.object({ accept: z.boolean() });
const RequestBody = z.object({ siteUrl: z.string().url(), title: z.string().min(3).max(120), detail: z.string().max(1000).default("") });
const DevLoginBody = z.object({ login: z.string().regex(LOGIN_RE, "letters, digits and dashes only (max 39)") });
const TicketBody = z.object({ ticket: z.string().min(1) });
const QuestionQuery = z.object({
  q: z.string().optional(),
  sort: z.enum(["top", "new", "unanswered"]).optional(),
  kind: z.enum(["question", "tutorial"]).optional(),
  toolId: z.string().optional(),
});
const VoteBody = z.object({ kind: z.enum(["star", "want"]), on: z.boolean().default(true) });
const CallbackQuery = z.object({ code: z.string().min(1), state: z.string().min(1) });

/** MCPify Hub (01-CONTRACTS §17). Reads are public; writes need `authorization: Bearer <session token>`. */
export function hubRoutes(app: FastifyInstance, { hub, hubService: svc, qa }: Ctx): void {
  const states = new OneTimeCodes<true>(10 * 60_000);
  const tickets = new OneTimeCodes<HubSession>(2 * 60_000);

  // ── sign-in ────────────────────────────────────────────────────────────────
  app.get("/hub/auth/config", async () => authConfig());

  app.get("/hub/auth/github", async (_req, reply) => {
    if (!hubEnv().github) throw new HttpError(503, "GitHub sign-in is not configured (set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET)");
    return reply.redirect(githubAuthorizeUrl(states.issue(true)));
  });

  /** GitHub sends the user here; we create a session and hand it to the web app through a one-time ticket. */
  app.get("/hub/auth/github/callback", async (req, reply) => {
    const { code, state } = parse(CallbackQuery, req.query, "query");
    if (!states.take(state)) throw new HttpError(400, "sign-in link expired or was already used; please try again");
    const user = await hub.upsertGithubUser(await githubProfile(code));
    const ticket = tickets.issue({ token: await hub.createSession(user.id), user: publicUser(user) });
    return reply.redirect(`${hubEnv().webUrl}/hub/auth?ticket=${encodeURIComponent(ticket)}`);
  });

  app.post("/hub/auth/exchange", async (req) => {
    const session = tickets.take(parse(TicketBody, req.body).ticket);
    if (!session) throw new HttpError(400, "sign-in ticket expired or was already used");
    return session;
  });

  /** Local sign-in by name: only when GitHub is not configured (demo laptops). */
  app.post("/hub/auth/dev", async (req): Promise<HubSession> => {
    if (!hubEnv().dev) throw new HttpError(403, "local sign-in is off; use Sign in with GitHub");
    const user = await hub.upsertLocalUser(parse(DevLoginBody, req.body).login);
    return { token: await hub.createSession(user.id), user: publicUser(user) };
  });

  app.post("/hub/auth/logout", async (req) => {
    const token = tokenOf(req);
    if (token) await hub.deleteSession(token);
    return { ok: true };
  });

  app.get("/hub/me", async (req): Promise<HubMe> => {
    const user = await mustViewer(hub, req);
    return { user: publicUser(user), maintainer: isMaintainer(user), mcpKey: user.mcpKey, ...(await svc.creditsOf(user.id)) };
  });

  app.post("/hub/me/mcp-key", async (req) => ({ mcpKey: await hub.rotateMcpKey((await mustViewer(hub, req)).id) }));

  // ── tools ──────────────────────────────────────────────────────────────────
  app.get("/hub/tools", async (req) => svc.list(await viewerOf(hub, req), parse(ListQuery, req.query, "query")));

  app.get("/hub/tools/:id", async (req) => svc.get(await viewerOf(hub, req), parse(IdParams, req.params, "params").id));

  app.post("/hub/tools", async (req) => svc.publish(await mustViewer(hub, req), parse(PublishBodySchema, req.body)));

  app.post("/hub/tools/:id/check", async (req) => {
    const viewer = await mustViewer(hub, req);
    const { id } = parse(IdParams, req.params, "params");
    const listing = await svc.get(viewer, id);
    if (listing.author !== viewer.login && !isMaintainer(viewer)) throw new HttpError(403, "only the author or a maintainer can run the check");
    return svc.check(id);
  });

  app.post("/hub/tools/:id/verify", async (req) => svc.verify(await mustViewer(hub, req), parse(IdParams, req.params, "params").id));

  /** "Add to my website" (§22): official copy of a Hub tool. Needs a Hub maintainer session (owner endpoints have no auth of their own). */
  app.post("/hub/tools/:id/adopt", async (req) =>
    svc.adopt(await mustViewer(hub, req), parse(IdParams, req.params, "params").id, parse(AdoptBodySchema, req.body).siteId));

  /** Per-website catalog (§22): official + community tools of one site. */
  app.get("/sites/:id/catalog", async (req) => svc.catalog(await viewerOf(hub, req), parse(IdParams, req.params, "params").id));

  app.post("/hub/tools/:id/star", async (req) =>
    svc.star(await mustViewer(hub, req), parse(IdParams, req.params, "params").id, parse(OnBody, req.body ?? {}).on));

  app.post("/hub/tools/:id/install", async (req) =>
    svc.install(await mustViewer(hub, req), parse(IdParams, req.params, "params").id, parse(OnBody, req.body ?? {}).on));

  app.get("/hub/tools/:id/fixes", async (req) => svc.fixes(parse(IdParams, req.params, "params").id));

  app.post("/hub/tools/:id/fixes", async (req) =>
    svc.proposeFix(await mustViewer(hub, req), parse(IdParams, req.params, "params").id, parse(FixBody, req.body)));

  app.post("/hub/fixes/:id/decide", async (req) =>
    svc.decideFix(await mustViewer(hub, req), parse(IdParams, req.params, "params").id, parse(DecideBody, req.body).accept));

  // ── requests, leaderboard, personal MCP ────────────────────────────────────
  app.get("/hub/requests", async () => svc.requests());

  app.post("/hub/requests", async (req) => svc.createRequest(await mustViewer(hub, req), parse(RequestBody, req.body)));

  // ── Q&A + AI explainers (§19) ──────────────────────────────────────────────
  app.get("/hub/questions", async (req) => qa.list(await viewerOf(hub, req), parse(QuestionQuery, req.query, "query")));

  app.post("/hub/questions", async (req) => qa.ask(await mustViewer(hub, req), parse(QuestionBodySchema, req.body)));

  app.get("/hub/questions/:id", async (req) => qa.thread(await viewerOf(hub, req), parse(IdParams, req.params, "params").id));

  app.post("/hub/questions/:id/answers", async (req) =>
    qa.answer(await mustViewer(hub, req), parse(IdParams, req.params, "params").id, parse(AnswerBodySchema, req.body).body));

  app.post("/hub/questions/:id/vote", async (req) => {
    const { kind, on } = parse(VoteBody, req.body);
    return qa.voteQuestion(await mustViewer(hub, req), parse(IdParams, req.params, "params").id, kind, on);
  });

  app.post("/hub/questions/:id/explainer", async (req) => qa.generateExplainer(await mustViewer(hub, req), parse(IdParams, req.params, "params").id));

  app.post("/hub/answers/:id/star", async (req) =>
    qa.starAnswer(await mustViewer(hub, req), parse(IdParams, req.params, "params").id, parse(OnBody, req.body ?? {}).on));

  app.post("/hub/answers/:id/accept", async (req) => qa.accept(await mustViewer(hub, req), parse(IdParams, req.params, "params").id));

  app.get("/hub/leaderboard", async () => svc.leaderboard());

  /** Used by the MCP server for `/u/<mcpKey>/mcp`. The key is the secret; it can be rotated from /hub/me. */
  app.get("/hub/mcp/:key", async (req) => svc.mcpCatalog(parse(z.object({ key: z.string().min(10) }), req.params, "params").key));
}
