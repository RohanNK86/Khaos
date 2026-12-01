import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { HUB_EXPLAINER_MIN_VOTES, type HubMe, type HubQuestion, type HubSession, type HubThread, type SiteHelpAnswer } from "@mcpify/contracts";
import { setClaudeForTests, type ClaudeLike } from "@mcpify/llm";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { createApi, type Api } from "../src/app.js";
import { dropDatabase, recreateDatabase } from "../src/db/client.js";
import { templateScript } from "../src/hub/explainer.js";
import { nextForExplainer } from "../src/hub/qa.js";
import { loadFixtures } from "../src/seed.js";
import { GOLDEN_APPLY } from "./helpers.js";

process.env.LLM_DISABLED = "1";
const DB = "mcpify_test_api_qa";
let api: Api;

beforeAll(async () => {
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;
  const dir = mkdtempSync(join(tmpdir(), "mcpify-qa-"));
  api = await createApi({
    databaseUrl: await recreateDatabase(DB), headless: true, selfRepair: false, hubAutoCheck: false, explainerSpeed: 0.05,
    blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")), fixtures: () => loadFixtures(),
  });
}, 60_000);
afterAll(async () => {
  await api?.close();
  await dropDatabase(DB);
});
afterEach(() => setClaudeForTests(null));

const call = async <T>(method: "GET" | "POST", url: string, token?: string, payload?: unknown) => {
  const r = await api.app.inject({ method, url, ...(payload !== undefined ? { payload: payload as object } : {}), headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.statusCode, body: (r.body && String(r.headers["content-type"]).includes("json") ? r.json() : undefined) as T, raw: r.rawPayload, type: r.headers["content-type"] };
};
const login = async (name: string) => (await call<HubSession>("POST", "/hub/auth/dev", undefined, { login: name })).body.token;
const credits = async (token: string) => (await call<HubMe>("GET", "/hub/me", token)).body.credits;

let asha: string, ravi: string, meera: string, kiran: string, q: HubQuestion;

describe("questions and answers", () => {
  test("ask (signed in only), linked to a tool, validated", async () => {
    [asha, ravi, meera, kiran] = (await Promise.all(["asha", "ravi", "meera", "kiran"].map(login))) as [string, string, string, string];
    expect((await call("POST", "/hub/questions", undefined, { title: "How do I apply?" })).status).toBe(401);
    expect((await call("POST", "/hub/questions", asha, { title: "short" })).status).toBe(400);
    expect((await call("POST", "/hub/questions", asha, { title: "Which tool is this?", toolId: "nope" })).status).toBe(404);
    const r = await call<HubThread>("POST", "/hub/questions", asha, {
      kind: "tutorial", title: "How do I apply for the state scholarship with MCPify?", body: "Step by step please, I have never used it.",
      toolId: GOLDEN_APPLY, tags: ["Scholarship"],
    });
    expect(r.status).toBe(200);
    q = r.body.question;
    expect(q).toMatchObject({ kind: "tutorial", author: "asha", toolId: GOLDEN_APPLY, tags: ["scholarship"], votes: 0, answers: 0, upNext: false });
    expect((await call<HubQuestion[]>("GET", "/hub/questions")).body.map((x) => x.id)).toEqual([q.id]);
  });

  test("answers; stars on answers pay the author; accept pays once and moves on re-accept", async () => {
    let t = (await call<HubThread>("POST", `/hub/questions/${q.id}/answers`, ravi, { body: "Open the Tools tab, choose Apply for scholarship and fill the form. You confirm before it sends." })).body;
    t = (await call<HubThread>("POST", `/hub/questions/${q.id}/answers`, meera, { body: "Keep your income certificate PDF ready. The dry run shows every step first." })).body;
    expect(t.question.answers).toBe(2);
    const [rAns, mAns] = [t.answers.find((a) => a.author === "ravi")!, t.answers.find((a) => a.author === "meera")!];

    expect((await call("POST", `/hub/answers/${rAns.id}/star`, ravi, { on: true })).status).toBe(400); // own answer
    t = (await call<HubThread>("POST", `/hub/answers/${mAns.id}/star`, asha, { on: true })).body;
    expect(t.answers[0]).toMatchObject({ author: "meera", stars: 1, starredByMe: true }); // most starred first
    expect(await credits(meera)).toBe(2);

    expect((await call("POST", `/hub/answers/${rAns.id}/accept`, ravi)).status).toBe(200); // local sign-in: everyone is a maintainer
    t = (await call<HubThread>("POST", `/hub/answers/${rAns.id}/accept`, asha)).body;
    expect(t.question.acceptedAnswerId).toBe(rAns.id);
    expect(t.answers[0]).toMatchObject({ author: "ravi", accepted: true }); // accepted first
    expect(await credits(ravi)).toBe(15);
    await call("POST", `/hub/answers/${mAns.id}/accept`, asha);
    expect(await credits(ravi)).toBe(0);
    expect(await credits(meera)).toBe(17);
    await call("POST", `/hub/answers/${rAns.id}/accept`, asha);
  });

  test("stars and 'I need this too' make a question up next for an explainer; no self-votes", async () => {
    expect((await call("POST", `/hub/questions/${q.id}/vote`, asha, { kind: "star" })).status).toBe(400);
    const other = (await call<HubThread>("POST", "/hub/questions", ravi, { title: "Does the network guard block uploads too?" })).body.question;
    await call("POST", `/hub/questions/${other.id}/vote`, asha, { kind: "want" });
    for (const [who, kind] of [[ravi, "star"], [meera, "want"], [kiran, "want"]] as const) await call("POST", `/hub/questions/${q.id}/vote`, who, { kind });
    const list = (await call<HubQuestion[]>("GET", "/hub/questions", meera)).body;
    expect(HUB_EXPLAINER_MIN_VOTES).toBe(3);
    expect(list[0]).toMatchObject({ id: q.id, stars: 1, wants: 2, votes: 3, upNext: true, wantedByMe: true, starredByMe: false });
    expect(list[1]).toMatchObject({ id: other.id, votes: 1, upNext: false });
    // filters
    expect((await call<HubQuestion[]>("GET", "/hub/questions?sort=unanswered")).body.map((x) => x.id)).toEqual([other.id]);
    expect((await call<HubQuestion[]>("GET", "/hub/questions?kind=tutorial")).body.map((x) => x.id)).toEqual([q.id]);
    expect((await call<HubQuestion[]>("GET", "/hub/questions?q=network")).body.map((x) => x.id)).toEqual([other.id]);
    // unvote
    await call("POST", `/hub/questions/${q.id}/vote`, kiran, { kind: "want", on: false });
    expect((await call<HubThread>("GET", `/hub/questions/${q.id}`)).body.question).toMatchObject({ votes: 2, upNext: false });
    await call("POST", `/hub/questions/${q.id}/vote`, kiran, { kind: "want" });
  });
});

describe("AI explainer videos", () => {
  test("a maintainer generates it: template script (no model) + a recorded .webm video", async () => {
    const other = (await call<HubQuestion[]>("GET", "/hub/questions?sort=unanswered")).body[0]!;
    expect((await call("POST", `/hub/questions/${other.id}/explainer`, asha)).status).toBe(409); // nothing to explain yet

    const started = (await call<HubThread>("POST", `/hub/questions/${q.id}/explainer`, meera)).body.question;
    expect(started.explainer).toMatchObject({ status: "generating", requestedBy: "meera" });
    expect((await call("POST", `/hub/questions/${q.id}/explainer`, meera)).status).toBe(409);
    await api.ctx.qa.pending.get(q.id);

    const done = (await call<HubThread>("GET", `/hub/questions/${q.id}`)).body.question;
    expect(done.explainer).toMatchObject({ status: "ready", scriptBy: "template" });
    expect(done.upNext).toBe(false); // done: no longer up next
    const titles = done.explainer!.scenes.map((s) => s.title);
    expect(titles[0]).toBe("How to do it");
    expect(titles).toEqual(expect.arrayContaining(["What you need", "Answer from @ravi", "Recap"]));
    const video = await call("GET", `/blobs/${done.explainer!.videoBlobId}`);
    expect(video.type).toBe("video/webm");
    expect(video.raw.subarray(0, 4).toString("hex")).toBe("1a45dfa3"); // EBML header: a real WebM file
  }, 60_000);

  test("with a model, Claude writes the script (personal identifiers redacted)", async () => {
    let prompt = "";
    const scenes = [1, 2, 3].map((n) => ({ title: `Scene ${n}`, narration: `Narration ${n}.`, bullets: [`point ${n}`] }));
    setClaudeForTests({
      messages: {
        parse: async (p: { messages: { content: string }[] }) => {
          prompt = p.messages[0]!.content;
          return { parsed_output: { scenes }, stop_reason: "end_turn", usage: {} };
        },
      },
    } as unknown as ClaudeLike);
    const t = (await call<HubThread>("POST", "/hub/questions", kiran, { title: "What if my OTP never arrives?", body: "My number is 9876543210" })).body;
    await call("POST", `/hub/questions/${t.question.id}/answers`, asha, { body: "Wait a minute, then use Resend OTP. You always type the OTP yourself." });
    await call("POST", `/hub/questions/${t.question.id}/explainer`, asha);
    await api.ctx.qa.pending.get(t.question.id);
    const done = (await call<HubThread>("GET", `/hub/questions/${t.question.id}`)).body.question;
    expect(done.explainer).toMatchObject({ status: "ready", scriptBy: "ai", scenes });
    expect(prompt).toContain("[phone]");
    expect(prompt).not.toContain("9876543210");
  }, 60_000);

  test("up-next pick: most votes, at least the minimum, oldest wins ties, skips ready/generating", () => {
    const at = (s: string) => `2026-12-0${s}T00:00:00.000Z`;
    const pick = (qs: Parameters<typeof nextForExplainer>[0]) => nextForExplainer(qs)?.createdAt;
    expect(pick([{ votes: 2, createdAt: at("1") }])).toBeUndefined();
    expect(pick([{ votes: 3, createdAt: at("2") }, { votes: 3, createdAt: at("1") }, { votes: 1, createdAt: at("3") }])).toBe(at("1"));
    const ready = { status: "ready" as const, scriptBy: "template" as const, scenes: [], requestedBy: "x", startedAt: at("1") };
    expect(pick([{ votes: 9, createdAt: at("1"), explainer: ready }, { votes: 4, createdAt: at("2"), explainer: { ...ready, status: "failed" } }])).toBe(at("2"));
  });

  test("template script without a tool uses the answers", () => {
    const s = templateScript({ kind: "question", title: "Why was my upload rejected", body: "", answers: [{ author: "ravi", body: "The file must be a PDF under 2 MB. Scan it again." }] });
    expect(s.map((x) => x.title)).toEqual(["The question", "Answer from @ravi", "Recap"]);
    expect(s[1]!.bullets).toEqual(["The file must be a PDF under 2 MB.", "Scan it again."]);
  });
});

describe("POST /help/ask", () => {
  const body = {
    origin: "http://localhost:5101",
    question: "What documents do I need? I am asha@example.com",
    passages: [
      { id: "t1", source: "tool", title: "Apply for scholarship: what you need", text: "Income certificate (PDF). Mobile number." },
      { id: "p1", source: "page", text: "Applications close on 31 December 2026. Fee: 0." },
    ],
  };

  test("503 without a model (the extension then shows local matches); 400 on bad input", async () => {
    expect((await call("POST", "/help/ask", undefined, body)).status).toBe(503);
    expect((await call("POST", "/help/ask", undefined, { ...body, passages: [] })).status).toBe(400);
  });

  test("grounded answer from the passages; unknown source ids dropped; personal data redacted, other numbers kept", async () => {
    let prompt = "";
    setClaudeForTests({
      messages: {
        parse: async (p: { messages: { content: string }[] }) => {
          prompt = p.messages[0]!.content;
          return { parsed_output: { answer: "An income certificate (PDF) and your mobile number.", sources: ["t1", "zz"], grounded: true }, stop_reason: "end_turn", usage: {} };
        },
      },
    } as unknown as ClaudeLike);
    const r = await call<SiteHelpAnswer>("POST", "/help/ask", undefined, body);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ answer: "An income certificate (PDF) and your mobile number.", sources: ["t1"], grounded: true });
    expect(prompt).toContain("[email]");
    expect(prompt).toContain("31 December 2026");
  });
});
