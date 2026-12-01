/**
 * AI explainer videos for the Hub's most-wanted questions (01-CONTRACTS §19).
 * 1. A short scene-by-scene script: Claude (Haiku) when credentials exist, otherwise a template built from the answers and the tool.
 * 2. The scenes are played in a 1280×720 page and recorded with Playwright into a .webm video (captions are burned in;
 *    the dashboard player can add a spoken voice with the browser's speech synthesis, timed with explainerSceneSeconds).
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { z } from "zod";
import { HubExplainerSceneSchema, explainerSceneSeconds, type HubExplainerScene, type Tool } from "@mcpify/contracts";
import { llmAvailable, parseJson, redactPersonal } from "@mcpify/llm";

export interface ExplainerInput {
  kind: "question" | "tutorial";
  title: string;
  body: string;
  /** Best answers first (accepted, then most starred). */
  answers: { author: string; body: string }[];
  tool?: Tool;
}

const ScriptSchema = z.object({ scenes: z.array(HubExplainerSceneSchema).min(3).max(7) });

const SYSTEM = `You write scripts for short explainer videos (30-60 seconds) shown in MCPify Hub, a community where people share AI tools that fill in website forms.
Use ONLY the question, the community answers and the tool steps you are given. Do not invent fees, dates, eligibility rules or links.
Write 3 to 7 scenes: an intro that restates the question, the explanation or the steps, and a short recap.
Each scene: a title (max 6 words), narration (1-3 plain, friendly sentences, max 60 words) and up to 4 short bullets.
If something depends on the official website (deadlines, eligibility), tell the viewer to check the official site.`;

/** Script for the video: Claude when available, the template otherwise (or when the model fails). */
export async function explainerScript(input: ExplainerInput): Promise<{ scenes: HubExplainerScene[]; by: "ai" | "template" }> {
  if (llmAvailable()) {
    try {
      const { scenes } = await parseJson(ScriptSchema, SYSTEM, redactPersonal(promptOf(input)), { maxTokens: 2000 });
      return { scenes, by: "ai" };
    } catch {
      // fall through to the template
    }
  }
  return { scenes: templateScript(input), by: "template" };
}

function promptOf(i: ExplainerInput): string {
  const tool = i.tool
    ? `\n\nLinked MCPify tool "${i.tool.title}" steps:\n${i.tool.steps.map((s, n) => `${n + 1}. ${s.intent}${s.risk === "auth" ? " (the person types this themselves)" : ""}`).join("\n")}`
    : "";
  const answers = i.answers.slice(0, 4).map((a, n) => `Answer ${n + 1} (by @${a.author}):\n${a.body.slice(0, 1500)}`).join("\n\n");
  return `${i.kind === "tutorial" ? "Tutorial request" : "Question"}: ${i.title}\n${i.body.slice(0, 1500)}\n\n${answers || "(no answers yet)"}${tool}`;
}

const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);
const sentences = (s: string) => s.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x.length > 2);

/** Narration of at most `max` characters, cut at a sentence boundary. */
function narrationOf(text: string, max = 420): string {
  let out = "";
  for (const s of sentences(text)) {
    if ((out + " " + s).trim().length > max) break;
    out = (out + " " + s).trim();
  }
  return out || clip(text.replace(/\s+/g, " ").trim(), max);
}

/** A script without a model: intro, what you need, the steps, the best answers, recap. */
export function templateScript(i: ExplainerInput): HubExplainerScene[] {
  const scenes: HubExplainerScene[] = [{
    title: clip(i.kind === "tutorial" ? "How to do it" : "The question", 80),
    narration: narrationOf(`${i.title.replace(/[?.!]*$/, "")}? ${i.body}`, 300),
    bullets: [clip(i.title, 120)],
  }];
  const t = i.tool;
  if (t) {
    const props = (t.inputSchema.properties ?? {}) as Record<string, { title?: string }>;
    const required = ((t.inputSchema.required ?? []) as string[]).map((k) => props[k]?.title ?? k);
    const uploads = t.steps.flatMap((s) => (s.action.type === "upload" ? [props[s.action.param]?.title ?? s.action.param] : []));
    if (required.length) {
      scenes.push({
        title: "What you need",
        narration: narrationOf(`Before you start, keep these ready: ${required.slice(0, 6).join(", ")}.${uploads.length ? ` You will also upload ${uploads.join(" and ")}.` : ""}`),
        bullets: required.slice(0, 5).map((r) => clip(r, 120)),
      });
    }
    const steps = t.steps.filter((s) => s.action.type !== "waitFor");
    for (let at = 0, part = 1; at < steps.length && part <= 2; at += 4, part++) {
      const chunk = steps.slice(at, at + 4);
      scenes.push({
        title: steps.length > 4 ? `The steps (${part})` : "The steps",
        narration: narrationOf(chunk.map((s, n) => `Step ${at + n + 1}: ${s.intent}${s.risk === "auth" ? ", which you type yourself" : ""}.`).join(" "), 500),
        bullets: chunk.map((s, n) => clip(`${at + n + 1}. ${s.intent}`, 120)),
      });
    }
  }
  for (const a of i.answers.slice(0, 2)) {
    const ss = sentences(a.body);
    scenes.push({ title: clip(`Answer from @${a.author}`, 80), narration: narrationOf(a.body), bullets: ss.slice(0, 3).map((s) => clip(s, 120)) });
  }
  const recap = [...(t ? [`Use the "${clip(t.title, 60)}" tool in MCPify`] : []), ...(i.answers[0] ? [clip(sentences(i.answers[0].body)[0] ?? "", 120)] : [])].filter(Boolean);
  scenes.push({
    title: "Recap",
    narration: "That's the short version. Check dates and eligibility on the official website, and ask a follow-up question in MCPify Hub if you get stuck.",
    bullets: [...recap, "Check dates and rules on the official site"].slice(0, 4),
  });
  return scenes.slice(0, 7);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page that plays the scenes (recorded into the video). `speed` < 1 shortens scenes (tests). */
export function explainerPage(title: string, scenes: HubExplainerScene[], speed = 1): string {
  const ms = scenes.map((s) => Math.round(explainerSceneSeconds(s) * 1000 * speed));
  const data = JSON.stringify({ scenes, ms }).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><title>playing</title><style>
*{box-sizing:border-box;margin:0}
body{width:1280px;height:720px;overflow:hidden;background-color:#F7F7F2;background-image:linear-gradient(to right,rgb(17 17 17/.035) 1px,transparent 1px),linear-gradient(to bottom,rgb(17 17 17/.035) 1px,transparent 1px);background-size:32px 32px;color:#111;font-family:"IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif}
.top{height:64px;display:flex;align-items:center;gap:16px;padding:0 48px;background:#111;color:#F7F7F2}
.logo{background:#E96B3D;color:#111;padding:4px 12px;font-family:"Chakra Petch",system-ui,sans-serif;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.q{font-weight:600;font-size:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}
.n{font-family:"Chakra Petch",system-ui,sans-serif;font-weight:700;font-size:18px;letter-spacing:.06em;color:#a9a9a2;font-variant-numeric:tabular-nums}
.stage{padding:44px 64px 0;height:480px}
h1{font-family:"Chakra Petch",system-ui,sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:-.01em;font-size:52px;line-height:1.05;margin-bottom:28px;padding-bottom:18px;border-bottom:1px solid #111;animation:in .5s cubic-bezier(.16,1,.3,1) both}
li{font-size:30px;line-height:1.3;margin:0 0 14px 34px;animation:in .5s cubic-bezier(.16,1,.3,1) both}
li::marker{color:#E96B3D}
.cap{position:absolute;left:48px;right:48px;bottom:44px;background:#111;color:#F7F7F2;font-size:24px;line-height:1.35;padding:14px 22px}
.bar{position:absolute;left:0;bottom:0;height:8px;background:#E96B3D;width:0}
@keyframes in{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
</style></head><body>
<div class="top"><span class="logo">MCPify Hub</span><span class="q">${esc(title)}</span><span class="n" id="n"></span></div>
<div class="stage" id="stage"></div><div class="cap" id="cap"></div><div class="bar" id="bar"></div>
<script>
const {scenes, ms} = ${data};
const total = ms.reduce((a, b) => a + b, 0);
const el = (t, c) => { const e = document.createElement(t); e.textContent = c; return e; };
let at = 0;
function show(i) {
  if (i >= scenes.length) { document.title = "done"; return; }
  const s = scenes[i], stage = document.getElementById("stage");
  stage.replaceChildren(el("h1", s.title));
  const ul = document.createElement("ul");
  s.bullets.forEach((b, k) => { const li = el("li", b); li.style.animationDelay = (0.4 + k * 0.5) + "s"; ul.appendChild(li); });
  stage.appendChild(ul);
  if (i === 0) stage.querySelectorAll("*").forEach((e) => { e.style.animation = "none"; }); // first frame = the poster: no fade-in
  document.getElementById("cap").textContent = s.narration;
  document.getElementById("n").textContent = (i + 1) + " / " + scenes.length;
  const bar = document.getElementById("bar");
  bar.style.transition = "none"; bar.style.width = (at / total * 100) + "%";
  requestAnimationFrame(() => { bar.style.transition = "width " + ms[i] + "ms linear"; at += ms[i]; bar.style.width = (at / total * 100) + "%"; });
  setTimeout(() => show(i + 1), ms[i]);
}
show(0);
</script></body></html>`;
}

/** Plays the scenes in headless Chromium and returns the recorded .webm. */
export async function recordExplainer(title: string, scenes: HubExplainerScene[], speed = 1): Promise<{ video: Buffer; durationSec: number }> {
  const dir = await mkdtemp(join(tmpdir(), "mcpify-explainer-"));
  const size = { width: 1280, height: 720 };
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: size, recordVideo: { dir, size } });
    const page = await context.newPage();
    const total = scenes.reduce((s, x) => s + explainerSceneSeconds(x), 0) * 1000 * speed;
    await page.setContent(explainerPage(title, scenes, speed));
    await page.waitForFunction(() => document.title === "done", undefined, { timeout: total + 15_000 });
    await page.waitForTimeout(Math.max(200, 800 * speed)); // hold the last frame briefly
    const video = page.video();
    await context.close(); // the video file is complete only after the context closes
    const path = await video!.path();
    return { video: await readFile(path), durationSec: Math.round(total / 100) / 10 };
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
}
