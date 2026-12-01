/** Side panel UI: tools for the active tab, form, run timeline, pauses, outputs, chat, settings. */
import { SiteHelpAnswerSchema, conceptLabel, prefillFor, profileValues, reusableValues, similarTools, type Need, type Run, type StepTrace, type Tool } from "@mcpify/contracts";
import type { FileBlob, NeedAnswer, RunHooks } from "@mcpify/engine";
import { chatTurn, ChatUnavailable, type ChatMessage } from "./chat.js";
import { executeRun, reportRun, type RunResult } from "./controller.js";
import { coerceInputs, formFields, type FormField, type RawValues } from "./form.js";
import { createGuard, guardRuleId, type BlockedRequest } from "./guard.js";
import { effectiveSafety, originOf, policyFor, type DryRunPolicy } from "./policy.js";
import { chromeTransport, createRemoteDriver } from "./remote-driver.js";
import { DEFAULT_API_BASE, loadAllTools, loadTools, type ToolSource } from "./tools-source.js";
import { conflictsFor, radarViewModel } from "./radar-view.js";
import { h, motion, mount } from "./ui.js";
import { chromeStorage, OpenVault, validPin, type Details } from "./vault.js";
import { PROFILE_INTERESTS, suggestServices } from "./schemes.js";
import { localAnswer, pagePassages, searchPassages, siteFaq, toolPassages, type Hit } from "./site-help.js";

interface State {
  tabId: number | null;
  origin: string | null;
  policy: DryRunPolicy;
  apiBase: string;
  source: ToolSource;
  tab: "tools" | "radar" | "chat" | "settings";
  dryRun: boolean;
  strictGuard: boolean;
  tool: Tool | null;
  values: RawValues;
  files: Map<string, FileBlob>;
  errors: Record<string, string>;
  running: boolean;
  traces: Map<string, StepTrace>;
  /** `draft` = what the person has typed so far (memory only, dropped with the need). */
  need: { need: Need; answer: (a: NeedAnswer) => void; draft?: string } | null;
  blocked: BlockedRequest[];
  result: RunResult | null;
  runError: string | null;
  chat: ChatMessage[];
  chatLog: { who: "user" | "assistant" | "system"; text: string }[];
  chatDisabled: string | null;
  /** What the person is typing in Chat; kept in state so a background re-render (page text, tool list) never clears it. */
  chatDraft: string;
  /** Saved details: exists on this device / unlocked in this panel (the key lives only in memory). */
  hasVault: boolean;
  vault: OpenVault | null;
  vaultMsg: string | null;
  /** Form fields that were filled from saved details or the previous form. */
  prefilled: Set<string>;
  /** Inputs of the last run, for "save my details" and similar-form suggestions. */
  lastInputs: Record<string, unknown>;
  /** All approved tools (every site), for suggestions. */
  allTools: Tool[];
  /** A suggested form on another site: opened once the tab has navigated there. */
  pending: { toolId: string; values: Details } | null;
  /** Visible text of the page in the tab (for "Ask about this site" and the FAQ). */
  pageText: string;
  helpQuery: string;
  help: Help | null;
  /** FAQ items the user opened (kept across re-renders). */
  faqOpen: Set<string>;
}

interface Help {
  question: string;
  loading: boolean;
  answer: string | null;
  /** "ai": written by MCPify's AI from the matches; "page": best matching sentences (no AI); "none": nothing found. */
  by: "ai" | "page" | "none";
  hits: Hit[];
}

const fixedTabId = Number(new URLSearchParams(location.search).get("tabId")) || null;
const app = document.getElementById("app")!;
const s: State = {
  tabId: null, origin: null, policy: policyFor(null), apiBase: DEFAULT_API_BASE, source: { source: "none", site: null, tools: [] },
  tab: "tools", dryRun: true, strictGuard: true, tool: null, values: {}, files: new Map(), errors: {}, running: false,
  traces: new Map(), need: null, blocked: [], result: null, runError: null, chat: [], chatLog: [], chatDisabled: null, chatDraft: "",
  hasVault: false, vault: null, vaultMsg: null, prefilled: new Set(), lastInputs: {}, allTools: [], pending: null,
  pageText: "", helpQuery: "", help: null, faqOpen: new Set(),
};
let abort: AbortController | null = null;

const render = () => mount(app, view());

// ── data ─────────────────────────────────────────────────────────────────────
async function refreshTab() {
  if (s.running) return;
  const tab = fixedTabId ? await chrome.tabs.get(fixedTabId) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const origin = originOf(tab?.url);
  const changed = origin !== s.origin || tab?.id !== s.tabId;
  s.tabId = tab?.id ?? null;
  s.origin = origin;
  void readPage().then((t) => { if (t !== s.pageText) { s.pageText = t; render(); } });
  if (!changed) return;
  s.help = null;
  s.policy = policyFor(origin);
  s.dryRun = s.policy.dryRunDefault;
  // Strict network guard by default only on third-party sites; on our demo portals "Next" is a draft-saving POST
  // and the engine's dry run already stops at the first commit step (same rule as the server).
  s.strictGuard = !s.policy.isDemo;
  // Remove a guard rule an interrupted earlier run may have left on this tab.
  if (s.tabId !== null) await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [guardRuleId(s.tabId)] }).catch(() => undefined);
  s.tool = null;
  s.result = null;
  s.source = origin ? await loadTools(s.apiBase, origin) : { source: "none", site: null, tools: [] };
  const pending = s.pending && s.source.tools.find((t) => t.id === s.pending!.toolId);
  if (pending) openForm(pending, s.pending!.values);
  s.pending = null;
  render();
}

async function loadFile(ref: string): Promise<FileBlob> {
  const chosen = s.files.get(ref);
  if (chosen) return chosen;
  const r = await fetch(chrome.runtime.getURL(`files/${encodeURIComponent(ref)}`)).catch(() => null);
  if (!r?.ok) throw new Error(`choose the file "${ref}" in the form first`);
  const mime = ref.endsWith(".pdf") ? "application/pdf" : ref.endsWith(".png") ? "image/png" : "application/octet-stream";
  return { name: ref, mime, bytes: new Uint8Array(await r.arrayBuffer()) };
}

/** Visible text of the page (empty when the page cannot be read, e.g. no access yet). */
async function readPage(): Promise<string> {
  if (s.tabId === null || s.running) return "";
  const driver = createRemoteDriver(chromeTransport(s.tabId), { banner: false, settleTimeoutMs: 2000 });
  return Promise.race([driver.pageText(), new Promise<string>((r) => setTimeout(() => r(""), 4000))]).catch(() => "");
}

// ── running ──────────────────────────────────────────────────────────────────
function hooks(): RunHooks {
  return {
    onNeed: (need) => new Promise((resolve) => {
      s.need = { need, answer: (a) => { s.need = null; resolve(a); render(); } };
      render();
    }),
    onStep: (t) => { s.traces.set(t.stepId, t); render(); },
    loadFile,
  };
}

async function startRun(tool: Tool, inputs: Record<string, unknown>): Promise<RunResult | null> {
  if (s.tabId === null || s.running) return null;
  const safety = effectiveSafety(s.policy, { dryRun: s.dryRun, strictGuard: s.strictGuard });
  const tabId = s.tabId;
  Object.assign(s, { running: true, traces: new Map(), blocked: [], result: null, runError: null, tool });
  abort = new AbortController();
  render();
  const transport = chromeTransport(tabId);
  const guard = createGuard(tabId, (b) => { s.blocked.push(b); render(); });
  try {
    s.result = await executeRun(tool, inputs, safety, {
      driver: createRemoteDriver(transport, { banner: safety.dryRun }),
      guard,
      banner: async (on) => { await transport.send({ kind: "mcpify:banner", on }); },
      report: (run) => reportRun(s.apiBase, run),
    }, hooks(), abort.signal);
    return s.result;
  } catch (e) {
    s.runError = e instanceof Error ? e.message : String(e);
    return null;
  } finally {
    s.running = false;
    s.need = null;
    abort = null;
    render();
  }
}

function submitForm(tool: Tool) {
  if (openConflicts(tool).length) return render(); // the person picks the right value first
  const { inputs, errors } = coerceInputs(formFields(tool), s.values);
  s.errors = errors;
  if (Object.keys(errors).length) return render();
  s.lastInputs = inputs;
  void startRun(tool, inputs);
}

async function sendChat(text: string) {
  s.chatLog.push({ who: "user", text });
  render();
  try {
    s.chat = await chatTurn(s.chat, text, {
      apiBase: s.apiBase, tools: s.source.tools,
      onAssistantText: (t) => { s.chatLog.push({ who: "assistant", text: t }); render(); },
      execute: async (tool, input) => {
        s.lastInputs = input;
        const r = await startRun(tool, input);
        if (!r) return { text: JSON.stringify({ error: s.runError ?? "the run could not start" }), isError: true };
        return { text: JSON.stringify({ run_id: r.run.id, status: r.run.status, outputs: r.run.outputs, blocked_requests: r.blocked }), isError: r.run.status === "failed" };
      },
    });
  } catch (e) {
    if (e instanceof ChatUnavailable) s.chatDisabled = e.message;
    else s.chatLog.push({ who: "system", text: e instanceof Error ? e.message : String(e) });
  }
  render();
}

// ── views ────────────────────────────────────────────────────────────────────
function view(): Node[] {
  const body = s.tab === "tools" ? toolsView() : s.tab === "radar" ? radarTab() : s.tab === "chat" ? chatView() : settingsView();
  return [header(), safetyCard(), tabs(), body, ...(s.running || s.result || s.runError ? [runView()] : [])];
}

function header() {
  const src = s.source.source;
  return h("header", { class: "head" }, [
    h("div", { class: "brand" }, [h("span", { class: "logo" }, "MCPify"), h("h1", {}, "Tools for this site")]),
    h("div", { class: "meta" }, [
      h("span", { class: `origin${s.origin ? "" : " none"}`, "data-testid": "origin", title: s.origin ?? undefined }, s.origin ?? "No web page in this tab"),
      h("span", { class: `badge ${src === "api" ? "api" : "warn"}`, "data-testid": "source" }, src === "api" ? "from API" : src === "bundled" ? "bundled demo tools" : "no tools"),
    ]),
  ]);
}

function safetyCard() {
  const p = s.policy;
  const eff = effectiveSafety(p, { dryRun: s.dryRun, strictGuard: s.strictGuard });
  return h("section", { class: `card safety ${eff.dryRun ? "is-safe" : "is-live"}` }, [
    h("div", { class: "safety-head" }, [
      h("h2", { class: "safety-title" }, "Safety"),
      h("span", { class: `pill${eff.dryRun ? "" : " live"}` }, eff.dryRun ? "Nothing is sent" : "Live: sends for real"),
    ]),
    h("label", { class: "toggle" }, [
      h("input", { type: "checkbox", class: "switch", "data-testid": "dry-run", checked: eff.dryRun, disabled: p.dryRunForced || s.running, onchange: (e: Event) => { s.dryRun = (e.target as HTMLInputElement).checked; render(); } }),
      h("b", {}, "Dry run"), h("span", { class: "muted" }, p.dryRunForced ? "(always on outside the demo portals)" : "(fill only, skip every send)"),
    ]),
    h("label", { class: "toggle" }, [
      h("input", { type: "checkbox", class: "switch", "data-testid": "strict-guard", checked: eff.strictGuard, disabled: p.guardForced || !eff.dryRun || s.running, onchange: (e: Event) => { s.strictGuard = (e.target as HTMLInputElement).checked; render(); } }),
      h("b", {}, "Network guard"), h("span", { class: "muted" }, "block every POST/PUT/PATCH/DELETE from this tab"),
    ]),
  ]);
}

const TAB_ORDER: State["tab"][] = ["tools", "radar", "chat", "settings"];
/** Last tab switch, so the segmented control's indicator slides from the previous tab. */
let tabMove = { from: 0, to: "tools" as State["tab"] };

function tabs() {
  const i = TAB_ORDER.indexOf(s.tab);
  if (tabMove.to !== s.tab) tabMove = { from: TAB_ORDER.indexOf(tabMove.to), to: s.tab };
  const slide = motion(`tab:${tabMove.from}>${i}`);
  const indicator = h("span", {
    class: "tab-indicator", "aria-hidden": "true", "data-slide": slide["data-enter"] === true,
    style: `--i:${i};--from:${tabMove.from}${slide.style ? `;${String(slide.style)}` : ""}`,
  });
  const tab = (id: State["tab"], label: string) =>
    h("button", { "aria-pressed": String(s.tab === id), "data-testid": `tab-${id}`, onclick: () => { s.tab = id; render(); } }, label);
  return h("nav", { class: "tabs", "aria-label": "Panel sections" }, [indicator, tab("tools", "Tools"), tab("radar", "Radar"), tab("chat", "Chat"), tab("settings", "Settings")]);
}

function toolsView() {
  if (!s.origin) return h("section", { class: "card empty" }, [h("span", { class: "icon i-compass", "aria-hidden": "true" }), h("p", {}, "Open a website in this tab. If the page is not on localhost, click the MCPify icon on it to give access.")]);
  if (s.tool && !s.running && !s.result) return formView(s.tool);
  const n = s.source.tools.length;
  const list = n
    ? h("section", {}, [
      h("div", { class: "section-title" }, [h("h3", {}, "What you can do here"), h("span", { class: "chip" }, `${n} tool${n === 1 ? "" : "s"}`)]),
      h("div", { class: "tool-list" }, s.source.tools.map((t) =>
        h("button", { class: "tool", "data-testid": `tool-${t.name}`, disabled: s.running, onclick: () => { openForm(t); render(); } }, [
          h("span", { class: "tool-head" }, [h("span", {}, t.title), h("span", { class: "tool-arrow", "aria-hidden": "true" })]),
          h("small", {}, t.description),
          h("span", { class: "tool-meta" }, [
            h("span", { class: "chip" }, `${t.steps.length} steps`),
            t.steps.some((st) => st.risk === "commit")
              ? h("span", { class: "chip sends" }, "sends · asks you first")
              : h("span", { class: "chip readonly" }, "read only"),
          ]),
        ]))),
    ])
    : h("section", { class: "card empty" }, [h("span", { class: "icon i-tools", "aria-hidden": "true" }), h("p", {}, "No approved MCPify tools for this site yet."), h("p", { class: "muted" }, `Checked ${s.apiBase}/sites/manifest and the bundled demo tools.`)]);
  return h("div", { class: "stack" }, [list, askCard(), faqCard()]);
}

// ── ask about this site + FAQ ────────────────────────────────────────────────
async function ask(question: string) {
  s.help = { question, loading: true, answer: null, by: "none", hits: [] };
  render();
  const fresh = await readPage();
  if (fresh) s.pageText = fresh;
  const hits = searchPassages(question, [...toolPassages(s.source.tools), ...pagePassages(s.pageText)], 8);
  let answer: string | null = null;
  let by: Help["by"] = "none";
  if (hits.length) {
    try {
      const r = await fetch(`${s.apiBase}/help/ask`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ origin: s.origin, question, passages: hits.map((x) => x.passage) }),
      });
      const parsed = r.ok ? SiteHelpAnswerSchema.safeParse(await r.json()) : null;
      if (parsed?.success) {
        answer = parsed.data.answer;
        by = "ai";
        const used = new Set(parsed.data.sources);
        if (used.size) hits.sort((a, b) => Number(used.has(b.passage.id)) - Number(used.has(a.passage.id)));
      }
    } catch {
      // API down: answer locally below
    }
    if (!answer) { answer = localAnswer(question, hits); by = "page"; }
  }
  if (s.help?.question === question) s.help = { question, loading: false, answer, by, hits: hits.slice(0, 3) };
  render();
}

function askCard() {
  const help = s.help;
  const label = help?.by === "ai" ? "AI answer from this page and its tools" : "Best match on this page";
  return h("section", { class: "card ask", "data-testid": "ask" }, [
    h("div", { class: "card-title" }, [h("span", { class: "icon i-ask", "aria-hidden": "true" }), h("h3", {}, "Ask about this site")]),
    h("form", { class: "row", onsubmit: (e: Event) => { e.preventDefault(); if (s.helpQuery.trim().length > 1) void ask(s.helpQuery.trim()); } }, [
      h("input", { "data-testid": "ask-input", type: "search", placeholder: "e.g. What documents do I need?", value: s.helpQuery, oninput: (e: Event) => { s.helpQuery = (e.target as HTMLInputElement).value; } }),
      h("button", { type: "submit", class: "primary", "data-testid": "ask-btn", disabled: help?.loading === true, "aria-busy": help?.loading ? "true" : undefined },
        help?.loading ? [h("span", { class: "spinner", "aria-hidden": "true", ...motion(null, true) }), h("span", { class: "sr-only" }, "…")] : "Ask"),
    ]),
    help?.loading ? h("div", { class: "skeleton", "aria-hidden": "true", ...motion(`ask-wait:${help.question}`, true) }, [h("span"), h("span"), h("span")]) : null,
    help && !help.loading
      ? help.answer
        ? h("div", { class: "answer", "data-testid": "help-answer", "data-by": help.by, ...motion(`answer:${help.question}:${help.by}`) }, [
          h("small", { class: "muted" }, label), h("p", {}, help.answer),
          help.hits.length ? h("details", {}, [
            h("summary", {}, "Where this comes from"),
            h("ul", { class: "sources" }, help.hits.map((x) => h("li", {}, [h("b", {}, x.passage.source === "tool" ? "MCPify tool: " : "This page: "), x.passage.text.length > 220 ? `${x.passage.text.slice(0, 219)}…` : x.passage.text]))),
          ]) : null,
        ])
        : h("p", { class: "muted not-found", "data-testid": "help-answer", "data-by": "none", ...motion(`answer:${help.question}:none`) }, "Not found on this page. Try other words, or look for the site's Help or Contact page.")
      : null,
    h("p", { class: "muted tiny" }, "Answers use only this page and the site's MCPify tools. Your question and the matching parts of the page may go to MCPify's AI with emails and phone numbers removed; your form values never do."),
  ]);
}

function faqCard() {
  const faq = siteFaq(s.source.site, s.source.tools, s.pageText);
  if (!faq.length) return null;
  return h("section", { class: "card faq", "data-testid": "faq" }, [
    h("div", { class: "card-title" }, [h("span", { class: "icon i-info", "aria-hidden": "true" }), h("h3", {}, "FAQ about this site")]),
    ...faq.map((x) => h("details", {
      "data-faq": x.q, open: s.faqOpen.has(x.q),
    }, [
      h("summary", {
        onclick: (e: Event) => {
          // Keep this controlled instead of waiting for the browser's later
          // `toggle` event. A side-panel re-render could otherwise recreate
          // the <details> closed just after a person clicks it.
          e.preventDefault();
          if (s.faqOpen.has(x.q)) s.faqOpen.delete(x.q); else s.faqOpen.add(x.q);
          render();
        },
      }, x.q),
      h("p", {}, x.a),
    ])),
  ]);
}

/** Open a tool's form: defaults, then saved details (if unlocked), then values carried over from the previous form. */
function openForm(t: Tool, carried: Details = {}) {
  const values = defaults(t);
  const prefilled = new Set<string>();
  const fill = (from: Details) => {
    for (const [k, v] of Object.entries(prefillFor(t, from))) {
      values[k] = v;
      prefilled.add(k);
    }
  };
  if (s.vault) fill(s.vault.details);
  fill(carried);
  Object.assign(s, { tool: t, values, prefilled, errors: {}, result: null, runError: null });
}

/** After unlocking: fill the still-empty fields of the open form from the saved details. */
function fillOpenForm() {
  if (!s.tool || !s.vault) return;
  for (const [k, v] of Object.entries(prefillFor(s.tool, s.vault.details))) {
    if (s.values[k] === undefined || s.values[k] === "") {
      s.values[k] = v;
      s.prefilled.add(k);
    }
  }
}

function defaults(t: Tool): RawValues {
  return Object.fromEntries(formFields(t).flatMap((f) => (f.defaultValue !== undefined ? [[f.key, f.defaultValue]] : [])));
}

function fieldInput(f: FormField) {
  const set = (v: string | boolean) => { s.values[f.key] = v; s.prefilled.delete(f.key); };
  const common = { "data-field": f.key, "aria-label": f.title };
  if (f.kind === "boolean") return h("input", { ...common, type: "checkbox", checked: s.values[f.key] === true, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) });
  if (f.kind === "enum") {
    return h("select", { ...common, onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
      [h("option", { value: "" }, "Choose…"), ...(f.options ?? []).map((o) => h("option", { value: o, selected: s.values[f.key] === o }, o))]);
  }
  if (f.kind === "file") {
    return h("input", {
      ...common, type: "file", onchange: async (e: Event) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;
        s.values[f.key] = file.name;
        s.files.set(file.name, { name: file.name, mime: file.type || "application/octet-stream", bytes: new Uint8Array(await file.arrayBuffer()) });
      },
    });
  }
  const type = f.kind === "integer" || f.kind === "number" ? "number" : f.kind === "date" ? "date" : f.kind === "email" ? "email" : f.sensitive ? "password" : "text";
  return h("input", { ...common, type, value: String(s.values[f.key] ?? ""), oninput: (e: Event) => set((e.target as HTMLInputElement).value) });
}

function formView(t: Tool) {
  return h("section", { class: "card tool-form", ...motion(`form:${t.id}`) }, [
    h("div", { class: "form-head" }, [
      h("div", {}, [h("h2", {}, t.title), h("p", { class: "muted" }, t.description)]),
    ]),
    s.hasVault && !s.vault ? unlockCard("Unlock your saved details to fill this form faster.", () => fillOpenForm()) : null,
    ...openConflicts(t).map(conflictCard),
    s.prefilled.size ? h("p", { class: "ok", "data-testid": "prefilled" }, `${s.prefilled.size} field${s.prefilled.size === 1 ? "" : "s"} filled from your details. Check them before you run.`) : null,
    h("form", { class: "form-fields", onsubmit: (e: Event) => { e.preventDefault(); submitForm(t); } }, [
      ...formFields(t).map((f) => h("label", { class: `field${s.prefilled.has(f.key) ? " is-prefilled" : ""}${s.errors[f.key] ? " has-error" : ""}` }, [
        f.kind === "boolean" ? h("span", { class: "row" }, [fieldInput(f), f.title]) : f.title + (f.required ? " *" : ""),
        f.kind === "boolean" ? null : fieldInput(f),
        s.prefilled.has(f.key) ? h("small", { class: "ok", "data-prefilled": f.key }, "✓ from your details") : null,
        f.description ? h("small", {}, f.kind === "file" ? `${f.description}. Default: ${String(f.defaultValue ?? "none")} (bundled sample)` : f.description) : null,
        s.errors[f.key] ? h("span", { class: "err" }, s.errors[f.key]!) : null,
      ])),
      h("div", { class: "form-actions" }, [
        h("button", { type: "submit", class: "primary", "data-testid": "run", disabled: openConflicts(t).length > 0 }, effectiveSafety(s.policy, { dryRun: s.dryRun, strictGuard: s.strictGuard }).dryRun ? "Dry run in this tab" : "Run in this tab"),
        h("button", { type: "button", onclick: () => { s.tool = null; render(); } }, "Back"),
      ]),
    ]),
  ]);
}

function needView() {
  const n = s.need;
  if (!n) return null;
  if (n.need.kind === "confirmation") {
    return h("div", { class: "card need", "data-testid": "need", role: "alert", ...motion(`need:${n.need.stepId}:confirm`, true) }, [
      h("h3", {}, "Confirm before sending"),
      h("p", {}, "The next step sends these details to the website:"),
      h("dl", {}, n.need.preview.flatMap((p) => [h("dt", {}, p.label), h("dd", {}, p.value)])),
      h("div", { class: "row" }, [
        h("button", { class: "primary", "data-testid": "approve", onclick: () => n.answer({ approve: true }) }, "Confirm and send"),
        h("button", { "data-testid": "reject", onclick: () => n.answer({ approve: false }) }, "Cancel"),
      ]),
    ]);
  }
  const need = n.need;
  // The typed value lives on this need (memory only) so a re-render from the next trace line never clears it; it goes with the need.
  return h("form", { class: "card need", "data-testid": "need", role: "alert", ...motion(`need:${need.stepId}:${need.param}`, true), onsubmit: (e: Event) => { e.preventDefault(); n.answer({ value: n.draft ?? "" }); } }, [
    h("h3", {}, need.param === "captcha" ? "Type the CAPTCHA" : need.param === "otp" ? "Type the OTP" : "Your input"),
    h("p", {}, need.prompt),
    h("input", { "data-testid": "need-input", type: need.sensitive ? "password" : "text", autocomplete: "one-time-code", required: true, value: n.draft ?? "", oninput: (e: Event) => { n.draft = (e.target as HTMLInputElement).value; } }),
    h("p", { class: "muted" }, "Typed by you, used once, never stored."),
    h("div", { class: "row" }, [
      h("button", { type: "submit", class: "primary", "data-testid": "need-submit" }, "Continue"),
      h("button", { type: "button", onclick: () => n.answer({}) }, "Cancel"),
    ]),
  ]);
}

function runView() {
  const tool = s.tool;
  const run: Run | undefined = s.result?.run;
  const status = run?.status ?? (s.runError ? "error" : "running");
  const blockedCount = s.result ? Math.max(s.result.blocked, s.blocked.length) : s.blocked.length;
  const steps = tool?.steps ?? [];
  const current = s.running && !s.need ? steps.find((st) => !s.traces.has(st.id))?.id : undefined;
  return h("section", { class: "card", "data-testid": "run-view", ...motion(`run:${tool?.id ?? ""}`) }, [
    h("div", { class: "run-head" }, [
      h("div", {}, [
        h("h2", {}, tool?.title ?? "Run"),
        h("span", { class: "status", "data-testid": "run-status", "data-status": status, ...motion(null, status === "running") }, status.replaceAll("_", " ")),
      ]),
      s.running ? h("button", { class: "small", onclick: () => abort?.abort() }, "Stop") : h("button", { class: "small", onclick: () => { Object.assign(s, { result: null, runError: null, tool: null }); render(); } }, "Done"),
    ]),
    steps.length ? progress(steps.filter((st) => s.traces.has(st.id)).length, steps.length, !s.running, status) : null,
    needView(),
    h("ol", { class: "timeline", "data-testid": "timeline" }, steps.map((st, n) => {
      const t = s.traces.get(st.id);
      const stepStatus = t?.status ?? "pending";
      const live = stepStatus === "awaiting" || st.id === current;
      return h("li", { "data-step": st.id, "data-status": stepStatus, class: st.id === current ? "current" : undefined, "aria-current": st.id === current ? "step" : undefined }, [
        h("span", { class: "num", "aria-hidden": "true" }, String(n + 1).padStart(2, "0")),
        h("span", { class: "dot", ...motion(t ? `dot:${st.id}:${stepStatus}` : null, live) }),
        h("span", { class: "txt" }, [h("span", { class: "intent" }, st.intent), t?.error ? h("span", { class: "why" }, t.error) : null]),
        stepValue(st, tool) ? h("span", { class: "val", title: stepValue(st, tool) }, stepValue(st, tool)) : null,
      ]);
    })),
    h("p", { class: "blocked-line", "data-testid": "blocked" }, [h("b", { "data-testid": "blocked-count" }, String(blockedCount)), ` request${blockedCount === 1 ? "" : "s"} blocked by the network guard`]),
    s.blocked.length ? h("ul", { class: "muted blocked-list" }, s.blocked.map((b) => h("li", {}, `${b.method} ${b.url}`))) : null,
    s.runError ? h("p", { class: "err" }, s.runError) : null,
    run && Object.keys(run.outputs).length
      ? h("dl", { class: "outputs", "data-testid": "outputs", ...motion(`outputs:${run.id}`) }, Object.entries(run.outputs).flatMap(([k, v]) => [h("dt", {}, k), h("dd", { "data-output": k }, v)]))
      : null,
    s.result ? h("p", { class: "muted", "data-testid": "report" }, s.result.reportId ? `Reported to MCPify (run ${s.result.reportId}).` : "Not reported (API not reachable).") : null,
    finished(run) && tool ? saveCard(tool, run!) : null,
    finished(run) && tool ? similarCard(tool, run!) : null,
  ]);
}

/** The value a step fills, from what the person typed (never sensitive inputs or files), for the answer column. */
function stepValue(st: Tool["steps"][number], tool: Tool | null): string | undefined {
  if (!tool || !("param" in st.action) || st.action.type === "upload" || st.action.type === "userInput") return undefined;
  const field = formFields(tool).find((f) => f.key === (st.action as { param: string }).param);
  const v = s.lastInputs[(st.action as { param: string }).param];
  if (!field || field.sensitive || v === undefined || v === "") return undefined;
  return typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
}

/** Progress bar of traced steps; the fill grows from the previous value. */
let lastProgress = 0;
function progress(done: number, total: number, over: boolean, status: string) {
  const p = total ? done / total : 0;
  const from = p >= lastProgress ? lastProgress : 0;
  const grow = motion(`progress:${done}/${total}`);
  if (!grow["data-enter"]) lastProgress = p;
  return h("div", { class: `progress${over ? " done" : ""}`, "data-status": status }, [
    h("div", { class: "bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(total), "aria-valuenow": String(done), "aria-label": "Steps done" }, [
      h("span", { ...grow, style: `--p:${p.toFixed(3)};--from:${from.toFixed(3)}${grow.style ? `;${String(grow.style)}` : ""}` }),
    ]),
    h("span", {}, `${done}/${total}`),
  ]);
}

const finished = (run?: Run) => run?.status === "succeeded" || run?.status === "dry_run_complete";

// ── saved details ────────────────────────────────────────────────────────────
/** PINs being typed, per box, in this panel's memory only: a background re-render keeps them; `takePin` hands one over and forgets it. */
const pinDrafts = new Map<string, string>();
function takePin(testid: string): string {
  const pin = pinDrafts.get(testid) ?? "";
  pinDrafts.delete(testid);
  return pin;
}

function pinInput(testid: string) {
  return h("input", { type: "password", inputmode: "numeric", autocomplete: "off", placeholder: "PIN (4-8 digits)", "data-testid": testid, value: pinDrafts.get(testid) ?? "", oninput: (e: Event) => { pinDrafts.set(testid, (e.target as HTMLInputElement).value); } });
}

async function unlock(pin: string): Promise<boolean> {
  try {
    s.vault = await OpenVault.unlock(chromeStorage, pin);
    s.vaultMsg = null;
    return true;
  } catch (e) {
    s.vaultMsg = e instanceof Error ? e.message : String(e);
    return false;
  }
}

function unlockCard(text: string, after: () => void) {
  return h("form", { class: "card", "data-testid": "unlock", onsubmit: async (e: Event) => { e.preventDefault(); if (await unlock(takePin("unlock-pin"))) after(); render(); } }, [
    h("p", {}, text),
    h("div", { class: "row" }, [pinInput("unlock-pin"), h("button", { type: "submit" }, "Unlock")]),
    s.vaultMsg ? h("p", { class: "err" }, s.vaultMsg) : null,
  ]);
}

/** "Save these details for next time?" Only personal, non-sensitive details; opt-in; encrypted on this device. */
function saveCard(tool: Tool, run: Run) {
  const offered = profileValues(tool, s.lastInputs, run.outputs);
  const toSave = s.vault ? s.vault.changes(offered) : offered;
  if (!Object.keys(toSave).length) {
    if (!s.vault) return null;
    const justSaved = s.vaultMsg?.startsWith("Saved") === true;
    return h("p", { class: justSaved ? "ok" : "muted", "data-testid": justSaved ? "vault-msg" : "saved-uptodate" }, justSaved ? s.vaultMsg! : "Your saved details are up to date.");
  }
  const save = async () => {
    const pin = takePin("save-pin");
    try {
      if (!s.vault) {
        if (s.hasVault) {
          if (!(await unlock(pin))) return render();
        } else {
          const bad = validPin(pin);
          if (bad) { s.vaultMsg = bad; return render(); }
          s.vault = await OpenVault.create(chromeStorage, pin);
          s.hasVault = true;
        }
      }
      await s.vault!.merge(toSave, "run", tool.name);
      s.vaultMsg = `Saved ${Object.keys(toSave).length} detail${Object.keys(toSave).length === 1 ? "" : "s"} on this device.`;
    } catch (e) {
      s.vaultMsg = e instanceof Error ? e.message : String(e);
    }
    render();
  };
  return h("section", { class: "card", "data-testid": "save-details", ...motion(`save:${run.id}`) }, [
    h("h3", {}, "Save these details for next time?"),
    h("dl", {}, Object.entries(toSave).flatMap(([c, v]) => [h("dt", {}, conceptLabel(c)), h("dd", {}, v)])),
    h("p", { class: "muted" }, "Encrypted with your PIN and kept only on this device. Never passwords, OTPs, CAPTCHAs, card, bank or Aadhaar numbers, files or declarations."),
    h("div", { class: "row" }, [
      s.vault ? null : pinInput("save-pin"),
      h("button", { class: "primary", "data-testid": "save-details-btn", onclick: () => void save() }, s.vault ? "Save" : s.hasVault ? "Unlock and save" : "Save with this PIN"),
    ]),
    s.vaultMsg ? h("p", { class: s.vaultMsg.startsWith("Saved") ? "ok" : "err", "data-testid": "vault-msg" }, s.vaultMsg) : null,
  ]);
}

// ── conflicts (vault v2) ─────────────────────────────────────────────────────
/** Conflicting saved details this form would be filled with. */
function openConflicts(t: Tool) {
  if (!s.vault) return [];
  const concepts = reusableConcepts(t, [...s.prefilled]);
  return conflictsFor(s.vault.history, concepts);
}

function reusableConcepts(t: Tool, keys: string[]): string[] {
  const filled = new Set(keys);
  return Object.entries(s.vault?.details ?? {}).filter(([c]) => Object.keys(prefillFor(t, { [c]: s.vault!.details[c]! })).some((k) => filled.has(k))).map(([c]) => c);
}

/** "Your name is “R. Kumar” on one form and “Ravi Kumar” on another…" with one button per value. */
function conflictCard(c: ReturnType<typeof openConflicts>[number]) {
  const pick = async (value: string) => {
    await s.vault!.resolve(c.concept, value);
    if (s.tool) for (const [k, v] of Object.entries(prefillFor(s.tool, { [c.concept]: value }))) s.values[k] = v;
    render();
  };
  return h("section", { class: "card conflict", "data-testid": "conflict", "data-concept": c.concept }, [
    h("p", {}, c.message),
    h("div", { class: "row" }, c.values.map((p) =>
      h("button", { "data-pick": p.value, onclick: () => void pick(p.value) }, [p.value, h("small", { class: "muted" }, ` (${p.source}${p.sourceRef ? `, ${p.sourceRef}` : ""})`)]))),
  ]);
}

// ── radar (on this device) ───────────────────────────────────────────────────
function radarTab() {
  const head = h("h2", {}, "What you may be owed");
  if (!s.hasVault) return h("section", { class: "card", "data-testid": "radar" }, [head, h("p", {}, "Save your details after a form first. The Radar then works out, on this device, every form you qualify for.")]);
  if (!s.vault) return h("section", { class: "card", "data-testid": "radar" }, [head, unlockCard("Unlock your saved details to see the Radar.", () => undefined)]);
  const vm = radarViewModel(s.vault.details, s.allTools);
  return h("section", { class: "card", "data-testid": "radar" }, [
    head,
    h("p", { class: "ok", "data-testid": "radar-note" }, vm.note),
    h("div", { class: "radar-total" }, [h("small", {}, "Unclaimed every year"), h("b", { "data-testid": "radar-total" }, vm.total), h("small", {}, `+ ${vm.nearby} within reach · demo data`)]),
    ...vm.lanes.map((lane) => h("div", { class: "lane" }, [
      h("h3", {}, lane.title),
      ...lane.cards.map((c) => h("div", { class: `radar-card ${lane.title === "Eligible" ? "yes" : lane.title === "Almost" ? "near" : "no"}`, "data-radar": c.toolId }, [
        h("div", { class: "row" }, [h("b", {}, c.title), c.amount ? h("span", { class: "badge" }, c.amount) : null, c.demoData ? h("span", { class: "badge demo" }, "demo data") : null]),
        c.gap ? h("p", { class: "gap" }, c.gap) : null,
        h("ul", {}, c.reasons.map((r) => h("li", {}, r))),
        c.window ? h("small", { class: "muted" }, c.window) : null,
        c.canFill ? h("button", { class: "primary", "data-testid": `radar-fill-${c.toolId}`, onclick: () => void fillFromRadar(c.toolId) }, "Fill and review") : null,
      ])),
    ])),
  ]);
}

/** Open the form prefilled from the saved details (navigating the tab when it is on another site). */
async function fillFromRadar(toolId: string) {
  const target = s.allTools.find((t) => t.id === toolId);
  if (!target || !s.vault) return;
  await openSuggested(target, s.vault.details);
}

// ── similar forms ────────────────────────────────────────────────────────────
/** Other forms that ask for what the user just gave; one click opens them already filled. */
function similarCard(tool: Tool, run: Run) {
  const carried: Details = { ...(s.vault?.details ?? {}), ...reusableValues(tool, s.lastInputs, run.outputs) };
  const list = similarTools(tool, Object.keys(carried), s.allTools);
  if (!list.length) return null;
  return h("section", { class: "card", "data-testid": "similar", ...motion(`similar:${run.id}`) }, [
    h("h3", {}, "Similar forms you may want to fill"),
    h("ul", { class: "similar" }, list.map((x) => {
      const target = s.allTools.find((t) => t.id === x.toolId)!;
      const elsewhere = new URL(target.startUrl).origin !== s.origin;
      return h("li", { "data-similar": target.name }, [
        h("b", {}, x.title),
        h("small", {}, `Reuses: ${x.reuses.join(", ")}${x.stillNeeded.length ? ` · still needs: ${x.stillNeeded.join(", ")}` : " · nothing else needed"}${elsewhere ? ` · on ${new URL(target.startUrl).host}` : ""}`),
        h("button", { class: "small", "data-testid": `fill-${target.name}`, onclick: () => void openSuggested(target, carried) }, "Fill this form"),
      ]);
    })),
  ]);
}

async function openSuggested(target: Tool, carried: Details) {
  const sameSite = new URL(target.startUrl).origin === s.origin && s.source.tools.some((t) => t.id === target.id);
  if (sameSite) {
    openForm(target, carried);
    s.tab = "tools";
    return render();
  }
  if (s.tabId === null) return;
  s.pending = { toolId: target.id, values: carried };
  Object.assign(s, { result: null, runError: null, tool: null });
  await chrome.tabs.update(s.tabId, { url: target.startUrl });
  // the tab listeners refresh the panel; a panel pinned to one tab (tests) polls until the new origin is loaded
  for (let i = 0; i < 40 && s.pending; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (fixedTabId) await refreshTab();
  }
}

function chatView() {
  const disabled = s.chatDisabled ?? (s.source.tools.length ? null : "No tools for this site.");
  return h("section", { class: "card" }, [
    h("div", { class: "card-title" }, [h("span", { class: "icon i-chat", "aria-hidden": "true" }), h("h3", {}, "Chat with this site's tools")]),
    s.chatLog.length ? h("div", { class: "chatlog" }, s.chatLog.map((m, i) => h("div", { class: `msg ${m.who}`, ...motion(`msg:${i}`) }, m.text))) : null,
    disabled ? h("p", { class: "muted chat-disabled", "data-testid": "chat-disabled" }, disabled) : null,
    h("form", { class: "chat-form", onsubmit: (e: Event) => {
      e.preventDefault();
      const text = s.chatDraft.trim();
      if (!text) return;
      s.chatDraft = "";
      void sendChat(text);
    } }, [
      h("textarea", { rows: 3, placeholder: "Describe the task, for example: check the status of SSP-2026-000123", value: s.chatDraft, disabled: !!disabled || s.running, oninput: (e: Event) => { s.chatDraft = (e.target as HTMLTextAreaElement).value; } }),
      h("button", { type: "submit", class: "primary", disabled: !!disabled || s.running }, "Send"),
    ]),
  ]);
}

function settingsView() {
  let base = s.apiBase;
  return h("section", { class: "card" }, [
    h("h2", {}, "Settings"),
    h("div", { class: "settings-api" }, [
    h("label", { class: "field" }, ["MCPify API", h("input", { value: base, "data-testid": "api-base", oninput: (e: Event) => { base = (e.target as HTMLInputElement).value; } })]),
    h("button", {
      class: "primary", onclick: async () => {
        s.apiBase = base.replace(/\/+$/, "");
        await chrome.storage.local.set({ apiBase: s.apiBase });
        s.allTools = await loadAllTools(s.apiBase);
        s.origin = null;
        await refreshTab();
      },
    }, "Save"),
    ]),
    s.origin && !s.policy.isDemo ? h("p", { class: "muted" }, `${s.origin} is not a demo portal: runs here are always dry runs with the network guard on.`) : null,
    detailsSection(),
  ]);
}

function detailsSection() {
  const head = h("h3", {}, "My saved details");
  const note = h("p", { class: "muted" }, "Encrypted with your PIN, stored only in this browser, never sent to MCPify or the AI.");
  if (!s.hasVault) return h("div", { "data-testid": "details" }, [head, note, h("p", {}, "Nothing saved yet. When a form finishes you can choose to save your details.")]);
  if (!s.vault) return h("div", { "data-testid": "details" }, [head, note, unlockCard("Enter your PIN to see or change them.", () => undefined)]);
  const details = s.vault.details;
  const entries = Object.entries(details).filter(([key]) => !key.startsWith("profile:"));
  return h("div", { "data-testid": "details" }, [
    head, note,
    entries.length
      ? h("table", { class: "details" }, entries.map(([c, v]) => h("tr", {}, [
        h("td", {}, conceptLabel(c)), h("td", { "data-detail": c }, v),
        h("td", {}, h("button", { class: "small", onclick: async () => { await s.vault!.forget(c); render(); } }, "Forget")),
      ])))
      : h("p", {}, "No form details saved yet."),
    h("div", { class: "row" }, [
      h("button", { "data-testid": "lock", onclick: () => { s.vault = null; s.prefilled.clear(); render(); } }, "Lock"),
      h("button", {
        "data-testid": "delete-details", onclick: async () => {
          if (!confirm("Delete all your saved details from this browser?")) return;
          await chromeStorage.remove();
          Object.assign(s, { vault: null, hasVault: false, vaultMsg: null });
          render();
        },
      }, "Delete all"),
    ]),
    profileInterests(details),
  ]);
}

function profileInterests(details: Details) {
  const selected = Object.fromEntries(PROFILE_INTERESTS.map(({ key }) => [key, details[key] === "yes"])) as Record<string, boolean>;
  return h("section", { class: "profile-interests", "data-testid": "profile-interests" }, [
    h("h3", {}, "Find services for me"),
    h("p", { class: "muted" }, "Choose what applies to you. These choices stay in your encrypted details and are used only in this browser."),
    ...PROFILE_INTERESTS.map(({ key, label }) => h("label", { class: "row" }, [
      h("input", { type: "checkbox", checked: selected[key], "data-profile-interest": key,
        onchange: (e: Event) => { selected[key] = (e.target as HTMLInputElement).checked; } }),
      label,
    ])),
    h("button", { "data-testid": "save-interests", onclick: async () => {
      await s.vault!.merge(Object.fromEntries(PROFILE_INTERESTS.map(({ key }) => [key, selected[key] ? "yes" : "no"])), "typed");
      render();
    } }, "Save my choices"),
    h("h3", {}, "Possible services"),
    h("p", { class: "muted" }, "Suggestions are based on your saved details here. Check eligibility and current dates on each official site."),
    ...suggestServices(details).map((item) => h("div", { class: "service-suggestion" }, [
      h("a", { href: item.url, target: "_blank", rel: "noopener noreferrer" }, item.title),
      h("small", {}, item.reason),
    ])),
    suggestServices(details).length ? null : h("p", { class: "muted" }, "Save a choice above or student details from a form to see suggestions."),
  ]);
}

// ── boot ─────────────────────────────────────────────────────────────────────
async function boot() {
  const stored = await chrome.storage.local.get("apiBase");
  if (typeof stored.apiBase === "string" && stored.apiBase) s.apiBase = stored.apiBase;
  s.hasVault = (await chromeStorage.get()) !== undefined;
  render();
  void loadAllTools(s.apiBase).then((tools) => { s.allTools = tools; render(); });
  await refreshTab();
  if (!fixedTabId) {
    chrome.tabs.onActivated.addListener(() => void refreshTab());
    chrome.tabs.onUpdated.addListener((_id, info) => { if (info.url || info.status === "complete") void refreshTab(); });
  }
}
void boot();
