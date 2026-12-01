/**
 * "Ask about this site" + FAQ (01-CONTRACTS §20). Everything here runs locally, without a model:
 * passages from the page's visible text and from the site's tools, a small keyword search over them,
 * and an FAQ built from the tools (and from question-like lines the page itself has).
 */
import type { Site, SiteHelpPassage, Tool } from "@mcpify/contracts";

export interface FaqItem { q: string; a: string }
export interface Hit { passage: SiteHelpPassage; score: number }

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

interface Prop { title?: string; description?: string; type?: string }
const propsOf = (t: Tool) => (t.inputSchema.properties ?? {}) as Record<string, Prop>;
const titleOf = (t: Tool, key: string) => propsOf(t)[key]?.title ?? key.replaceAll("_", " ");

function toolFacts(t: Tool) {
  const required = ((t.inputSchema.required ?? []) as string[]).filter((k) => propsOf(t)[k]?.type !== "boolean");
  const uploads = t.steps.flatMap((s) => (s.action.type === "upload" ? [titleOf(t, s.action.param)] : []));
  const auth = t.steps.filter((s) => s.risk === "auth").map((s) => s.intent);
  const commits = t.steps.filter((s) => s.risk === "commit").length;
  const outputs = t.outputs.map((o) => o.replaceAll("_", " "));
  return { required: required.map((k) => titleOf(t, k)), uploads, auth, commits, outputs };
}

/** Facts about each tool, phrased so keyword search finds them ("documents", "OTP", "what do I get"). */
export function toolPassages(tools: Tool[]): SiteHelpPassage[] {
  return tools.flatMap((t, i) => {
    const f = toolFacts(t);
    const out: SiteHelpPassage[] = [{ id: `t${i}a`, source: "tool", title: t.title, text: clean(`${t.title}: ${t.description}. MCPify can do this in this tab in ${t.steps.length} steps.`).slice(0, 1200) }];
    if (f.required.length || f.uploads.length) {
      out.push({ id: `t${i}b`, source: "tool", title: `${t.title}: what you need`, text: clean(`To ${t.title.toLowerCase()} you need: ${list(f.required)}.${f.uploads.length ? ` Documents to upload: ${list(f.uploads)}.` : ""}`).slice(0, 1200) });
    }
    if (f.auth.length) {
      out.push({ id: `t${i}c`, source: "tool", title: `${t.title}: login, OTP or CAPTCHA`, text: clean(`${t.title} asks for: ${list(f.auth)}. You type these yourself; MCPify never stores passwords, OTPs or CAPTCHAs.`).slice(0, 1200) });
    }
    if (f.outputs.length) {
      out.push({ id: `t${i}d`, source: "tool", title: `${t.title}: what you get`, text: clean(`At the end of ${t.title.toLowerCase()} you get: ${list(f.outputs)}.`).slice(0, 1200) });
    }
    out.push({ id: `t${i}e`, source: "tool", title: `${t.title}: steps`, text: clean(t.steps.map((s, n) => `${n + 1}. ${s.intent}`).join(" ")).slice(0, 1200) });
    return out;
  });
}

/** The page's visible text in chunks of about 400 characters (line boundaries kept), at most 60. */
export function pagePassages(text: string): SiteHelpPassage[] {
  const lines = text.split(/\n+/).map(clean).filter((l) => l.length > 1);
  const chunks: string[] = [];
  let cur = "";
  for (const l of lines) {
    if (cur && (cur + " " + l).length > 400) { chunks.push(cur); cur = ""; }
    cur = cur ? `${cur} ${l}` : l;
  }
  if (cur) chunks.push(cur);
  return chunks.filter((c) => c.length >= 20).slice(0, 60).map((c, i) => ({ id: `p${i}`, source: "page", text: c.slice(0, 1200) }));
}

const STOP = new Set("the and for you your are can how what when where which who why does did this that with from have has will was were into about there their them then than but not any all our out get got its it's i'm is am do to of in on at by or an a be my me we if so as up".split(" "));
/** Everyday words → words sites and tools use. */
const SYNONYMS: Record<string, string[]> = {
  document: ["upload", "certificate", "file", "pdf", "proof"], documents: ["upload", "certificate", "file", "pdf", "proof"],
  need: ["required", "need"], required: ["need"], fee: ["fee", "pay", "payment", "amount", "₹"], pay: ["fee", "payment", "amount"],
  cost: ["fee", "amount", "pay"], status: ["track", "check", "status"], track: ["status"], otp: ["otp", "code", "verify"],
  deadline: ["last", "date", "close", "closes"], last: ["deadline", "close"], date: ["deadline", "date"], login: ["sign", "password", "login"],
  get: ["receive", "output", "receipt"], receipt: ["receipt", "reference", "id"], apply: ["application", "apply", "register"],
  help: ["contact", "helpline", "support", "email"], contact: ["helpline", "support", "email", "phone"], eligible: ["eligibility", "criteria"],
  eligibility: ["eligible", "criteria", "income"], safe: ["never", "stored", "dry"], data: ["stored", "store", "sent"],
};

export const tokens = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}₹]+/gu) ?? []).filter((w) => w.length > 1 && !STOP.has(w));
const stem = (w: string) => w.replace(/(ing|ies|es|s)$/, "");

/** Keyword search with idf weights, simple stems and synonyms; title hits count double. Best first. */
export function searchPassages(question: string, passages: SiteHelpPassage[], k = 5): Hit[] {
  const q = tokens(question);
  if (!q.length || !passages.length) return [];
  const terms = new Map<string, number>(); // stem → weight (synonyms count half)
  for (const w of q) {
    terms.set(stem(w), 1);
    for (const s of SYNONYMS[w] ?? []) if (!terms.has(stem(s))) terms.set(stem(s), 0.5);
  }
  const docs = passages.map((p) => ({ p, body: new Set(tokens(p.text).map(stem)), head: new Set(tokens(p.title ?? "").map(stem)) }));
  const df = (t: string) => docs.filter((d) => d.body.has(t) || d.head.has(t)).length;
  const idf = new Map([...terms.keys()].map((t) => [t, Math.log(1 + docs.length / (1 + df(t)))]));
  return docs
    .map(({ p, body, head }) => {
      let score = 0;
      for (const [t, w] of terms) score += (body.has(t) ? w : 0) * idf.get(t)! + (head.has(t) ? w : 0) * idf.get(t)!;
      return { passage: p, score: Math.round(score * 100) / 100 };
    })
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/** The most relevant sentences of the best passage (no model): up to ~300 characters. */
export function localAnswer(question: string, hits: Hit[]): string | null {
  const best = hits[0]?.passage;
  if (!best) return null;
  const q = new Set(tokens(question).map(stem));
  const sentences = best.text.split(/(?<=[.!?])\s+/);
  const ranked = sentences.map((s, i) => ({ s, i, n: tokens(s).filter((w) => q.has(stem(w))).length })).sort((a, b) => b.n - a.n || a.i - b.i);
  const keep = ranked.slice(0, 2).sort((a, b) => a.i - b.i).map((x) => x.s).join(" ");
  return keep.length > 300 ? `${keep.slice(0, 299)}…` : keep;
}

/** Questions the page itself answers: lines ending in "?" followed by their answer text. */
export function pageFaq(text: string, max = 5): FaqItem[] {
  const lines = text.split(/\n+/).map(clean).filter(Boolean);
  const out: FaqItem[] = [];
  for (let i = 0; i < lines.length && out.length < max; i++) {
    const q = lines[i]!;
    if (!q.endsWith("?") || q.length < 10 || q.length > 150) continue;
    let a = "";
    for (let j = i + 1; j < lines.length && !lines[j]!.endsWith("?") && a.length < 300; j++) a = `${a} ${lines[j]}`.trim();
    if (a.length >= 5) out.push({ q, a: a.length > 300 ? `${a.slice(0, 299)}…` : a });
  }
  return out;
}

/** FAQ for the site from its MCPify tools (no model), then the page's own questions. At most `max`. */
export function siteFaq(site: Site | null, tools: Tool[], pageText = "", max = 10): FaqItem[] {
  const out: FaqItem[] = [];
  for (const t of tools) {
    const f = toolFacts(t);
    out.push({ q: `How do I ${t.title.charAt(0).toLowerCase()}${t.title.slice(1)}?`, a: `Choose "${t.title}" in the Tools tab and fill the short form. MCPify does the ${t.steps.length} steps on this page while you watch${f.commits ? ", and asks you to confirm before anything is sent" : ""}.` });
    if (f.required.length || f.uploads.length) {
      out.push({ q: `What do I need for "${t.title}"?`, a: `${f.required.length ? `${list(f.required)}.` : ""}${f.uploads.length ? ` Keep ${list(f.uploads)} ready to upload.` : ""}`.trim() });
    }
    if (f.auth.length) out.push({ q: `Will "${t.title}" ask for a login, OTP or CAPTCHA?`, a: `Yes: ${list(f.auth.map((x) => x.toLowerCase()))}. You type these yourself; MCPify never stores them.` });
    if (f.outputs.length) out.push({ q: `What do I get at the end of "${t.title}"?`, a: `${list(f.outputs)}.` });
  }
  if (tools.length) {
    out.push({ q: "Is my data sent anywhere?", a: `Only to ${site?.name ?? "this website"}, and only after you confirm. A dry run fills and checks the form but sends nothing. Saved details stay encrypted on this device.` });
  }
  const seen = new Set(out.map((x) => x.q.toLowerCase()));
  for (const x of pageFaq(pageText)) if (!seen.has(x.q.toLowerCase())) out.push(x);
  return out.slice(0, max);
}
