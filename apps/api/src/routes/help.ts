import type { FastifyInstance } from "fastify";
import { SiteHelpAnswerSchema, SiteHelpAskBodySchema, type SiteHelpAnswer } from "@mcpify/contracts";
import { LlmError, llmAvailable, parseJson, redactPersonal } from "@mcpify/llm";
import { HttpError, parse } from "../http.js";
import { RateLimiter } from "./agent.js";

const SYSTEM = `You answer questions about one website for the MCPify browser extension.
Use ONLY the numbered passages (visible text of the page and facts about the site's MCPify tools). Never use outside knowledge.
Answer in at most 80 words, in plain language. Quote exact amounts, dates and document names from the passages.
If the passages do not contain the answer, set grounded to false and say you could not find it on this page, and suggest the site's help or contact page.
Never ask for personal details. For eligibility or deadlines, add that the official site has the final word.
List the ids of the passages you used in sources.`;

/** POST /help/ask: "Ask about this site" (01-CONTRACTS §20). Grounded in passages the extension sends; personal identifiers are redacted. */
export function helpRoutes(app: FastifyInstance, limiter = new RateLimiter(20)): void {
  app.post("/help/ask", async (req): Promise<SiteHelpAnswer> => {
    if (!limiter.allow(req.ip)) throw new HttpError(429, "rate limit: at most 20 questions per minute");
    const body = parse(SiteHelpAskBodySchema, req.body);
    if (!llmAvailable()) throw new HttpError(503, "AI answers are off (no LLM credentials on the server); the extension shows the best matching passages instead");
    const passages = body.passages.map((p) => `[${p.id}] (${p.source}${p.title ? `: ${redactPersonal(p.title)}` : ""}) ${redactPersonal(p.text)}`).join("\n\n");
    try {
      const out = await parseJson(SiteHelpAnswerSchema, SYSTEM, `Website: ${body.origin}\n\nPassages:\n${passages}\n\nQuestion: ${redactPersonal(body.question)}`, { maxTokens: 800 });
      const ids = new Set(body.passages.map((p) => p.id));
      return { ...out, sources: out.sources.filter((s) => ids.has(s)) };
    } catch (e) {
      if (e instanceof LlmError && e.reason === "unavailable") throw new HttpError(503, e.message);
      throw new HttpError(502, `could not get an AI answer: ${(e as Error).message}`);
    }
  });
}
