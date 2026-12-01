/**
 * pnpm --filter @mcpify/api hub:demo — fill the MCPify Hub with demo community activity:
 * 6 fictional users publish 5 working tools for the demo portals (real health-check dry runs), star and install each
 * other's tools, post requests, and ask/answer 6 questions (votes, accepted answers). Same code paths as the web app.
 *
 * Idempotent: does nothing if the demo users already published. Needs Postgres; the health checks also need the demo
 * portals running (otherwise the tools stay "unchecked" and a maintainer can run the check later from the Hub).
 * Every person and value here is fictional demo data.
 */
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { ToolSchema, type Tool } from "@mcpify/contracts";
import { openDb } from "./db/client.js";
import { isMaintainer } from "./hub/auth.js";
import { QaService } from "./hub/qa.js";
import { HubService } from "./hub/service.js";
import { HubStore, type UserRow } from "./hub/store.js";
import { DATA, loadEnv, p } from "./paths.js";
import { RunManager } from "./runs/run-manager.js";
import { loadFixtures } from "./seed.js";
import { Store } from "./store.js";

export const DEMO_USERS = ["meera", "ravi", "asha", "kiran", "imran", "priya"] as const;
type Login = (typeof DEMO_USERS)[number];

/** A community tool: a golden tool's steps re-published under the author's own name, or a tool built here. */
interface DemoTool {
  author: Login;
  name: string;
  title: string;
  description: string;
  summary: string;
  tags: string[];
  exampleInputs: Record<string, string>;
  from?: string; // golden tool name (site slug + "." + name) to copy the steps of
}

const DEMO_TOOLS: DemoTool[] = [
  {
    author: "meera", name: "check_pass_status", title: "Check bus pass status",
    description: "Look up a student bus pass on the Student Bus Pass Portal (DEMO) by its pass number. Read-only: nothing is submitted. Returns pass_status.",
    summary: "Tells you if your bus pass is active, renewed or expired. Just the pass number, nothing is sent.",
    tags: ["buspass", "status", "students"], exampleInputs: { pass_number: "BPS-2025-004217" },
  },
  {
    author: "ravi", name: "track_my_application", from: "scholarship.check_application_status", title: "Track my scholarship application",
    description: "Track a Post-Matric Scholarship application on the State Scholarship Portal (DEMO) with the Application ID and date of birth. Read-only. Returns application_status.",
    summary: "Quick status check for the post-matric scholarship. I use it every week while waiting for approval.",
    tags: ["scholarship", "status", "karnataka"], exampleInputs: { application_id: "SSP-2026-000123", date_of_birth: "2005-04-12" },
  },
  {
    author: "asha", name: "see_pending_fees", from: "fees.check_dues", title: "See my pending university fees",
    description: "Log in to the University Fee Portal (DEMO) with the student ID and read the pending dues. Read-only.",
    summary: "Shows what you still owe this semester before the late fee kicks in.",
    tags: ["fees", "university", "dues"], exampleInputs: { student_id: "DEMO2026001" },
  },
  {
    author: "kiran", name: "renew_student_pass", from: "buspass.renew_bus_pass", title: "Renew student bus pass (6 months)",
    description: "Renew a student bus pass on the Student Bus Pass Portal (DEMO): pass lookup, route, dates, photo and OTP. Pauses for the person at the OTP and before submitting.",
    summary: "Full renewal in one go. It stops for your OTP and asks before it submits.",
    tags: ["buspass", "renewal", "students"], exampleInputs: { pass_number: "BPS-2025-004217", date_of_birth: "2004-08-19", confirm_details: "true", route: "Route 12: Railway Station - Demo Government College", from_date: "2026-12-01", to_date: "2027-05-31" },
  },
  {
    author: "imran", name: "pay_fees_online", from: "fees.pay_semester_fee", title: "Pay semester fee online",
    description: "Pay the semester fee on the University Fee Portal (DEMO). Always asks before paying; the card step is done by the person.",
    summary: "Pays the semester fee with a confirmation before anything is charged. Demo card only.",
    tags: ["fees", "payment"], exampleInputs: { student_id: "DEMO2026001", name_on_card: "Imran Demo" },
  },
];

const STARS: [Login, string][] = [
  ["ravi", "check_pass_status"], ["asha", "check_pass_status"], ["kiran", "check_pass_status"], ["priya", "check_pass_status"],
  ["meera", "track_my_application"], ["priya", "track_my_application"], ["imran", "track_my_application"],
  ["meera", "see_pending_fees"], ["imran", "see_pending_fees"],
  ["meera", "renew_student_pass"], ["priya", "renew_student_pass"],
  ["asha", "pay_fees_online"],
];
const INSTALLS: [Login, string][] = [["priya", "check_pass_status"], ["priya", "track_my_application"], ["ravi", "check_pass_status"], ["asha", "track_my_application"]];

const REQUESTS: { author: Login; site: string; title: string; detail: string }[] = [
  { author: "priya", site: "scholarship", title: "Download my scholarship acknowledgement", detail: "After applying I need the acknowledgement page saved as a PDF for my college office." },
  { author: "imran", site: "fees", title: "Pay hostel fee", detail: "Same portal has a hostel fee section. A tool like the semester fee one would help a lot of us." },
];

interface DemoQuestion {
  author: Login; kind?: "question" | "tutorial"; title: string; body: string; tags: string[];
  site?: string; tool?: string; wants?: Login[];
  answers: { author: Login; body: string; stars?: Login[]; accepted?: boolean }[];
}

const QUESTIONS: DemoQuestion[] = [
  {
    author: "priya", title: "Which documents do I need for the post-matric scholarship?", site: "scholarship", tags: ["scholarship", "documents"],
    body: "First time applying. What should I keep ready before I start the form?", wants: ["kiran", "imran"],
    answers: [
      { author: "asha", body: "Keep your income certificate (PDF), mobile phone for the OTP, Class 12 marks and college details. The form has 3 pages.", stars: ["priya", "ravi"], accepted: true },
      { author: "ravi", body: "Also your category (OBC/SC/ST) and annual family income. The tool asks for them one by one." },
    ],
  },
  {
    author: "kiran", title: "Bus pass renewal stops at the OTP step. Is that normal?", tool: "renew_student_pass", tags: ["buspass", "otp"],
    body: "My renewal run paused and asked for an OTP. Did something break?",
    answers: [
      { author: "meera", body: "Yes, that is on purpose: OTP, CAPTCHA and the final submit are always done by you. Type the OTP from your phone and it continues.", stars: ["kiran", "asha"], accepted: true },
    ],
  },
  {
    author: "imran", title: "Does the fee tool store my card details anywhere?", site: "fees", tags: ["fees", "privacy"],
    body: "I don't want my card saved by any website or bot.",
    answers: [
      { author: "asha", body: "No. Card and OTP values are never stored by MCPify (not in logs, receipts or the database). The card step is done by you.", stars: ["imran"], accepted: true },
    ],
  },
  {
    author: "asha", title: "What does 'dry run' mean on a Hub tool?", tags: ["hub", "basics"],
    body: "Some tools say 'Preview mode: dry run only'.", wants: ["priya"],
    answers: [
      { author: "meera", body: "A dry run fills every step and checks it, but sends nothing. New community tools only run as dry runs until a maintainer verifies them.", stars: ["asha", "priya", "kiran"], accepted: true },
    ],
  },
  {
    author: "ravi", kind: "tutorial", title: "How do I record a tool for my college portal?", tags: ["recording", "tutorial"],
    body: "Please make a short tutorial: record a task once, test it with a dry run and publish it here.", wants: ["priya", "kiran", "imran", "asha"],
    answers: [
      { author: "meera", body: "Run the recorder (Record page shows the command), do the task once, press Ctrl+Shift+S. Then dry-run the draft and publish it from Hub → Publish." },
    ],
  },
  {
    author: "meera", title: "Can Sahayak talk to me in Kannada?", tags: ["voice", "kannada"],
    body: "My grandmother would rather speak than type.", wants: ["ravi"],
    answers: [
      { author: "ravi", body: "Yes, Sahayak answers in Kannada, Hindi or English, whichever you speak. It still asks before submitting." },
    ],
  },
];

/** A draft community tool: a fresh id, the author's name and title, steps copied from a golden tool or built here. */
function draftOf(d: DemoTool, golden: Map<string, Tool>, buspassOrigin: string): Tool {
  const now = new Date().toISOString();
  const base = d.from ? golden.get(d.from) : statusTool(buspassOrigin);
  if (!base) throw new Error(`golden tool ${d.from} not found in fixtures/tools`);
  const { createdFrom: _ignored, ...rest } = base;
  return ToolSchema.parse({ ...rest, id: randomUUID(), name: d.name, title: d.title, description: d.description, version: 1, status: "draft", createdAt: now, updatedAt: now });
}

/** "Check bus pass status": the portal's /status page (pass number in, status text out), read-only. */
function statusTool(origin: string): Tool {
  const now = new Date().toISOString();
  const box = [{ kind: "testid", value: "pass_number" }, { kind: "id", value: "txtStatusPassNo" }, { kind: "name", value: "passNumber" }, { kind: "label", value: "Pass Number" }];
  const btn = [{ kind: "testid", value: "check" }, { kind: "id", value: "btnCheck" }, { kind: "role", role: "button", name: "Check Status" }, { kind: "text", value: "Check Status" }];
  const out = [{ kind: "id", value: "lblPassStatus" }];
  return ToolSchema.parse({
    id: randomUUID(), siteId: "site-buspass", name: "check_pass_status", title: "", description: "", version: 1, status: "draft",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["pass_number"],
      properties: { pass_number: { type: "string", pattern: "^BPS-\\d{4}-\\d{6}$", title: "Pass number" } },
    },
    outputs: ["pass_status"], startUrl: `${origin}/status`, createdAt: now, updatedAt: now,
    steps: [
      { id: "open_status_page", intent: "Open the pass status page", action: { type: "navigate", url: `${origin}/status` }, locators: [], pre: [], post: [{ kind: "textPresent", text: "Check Pass Status" }], risk: "read", repair: "auto" },
      { id: "enter_pass_number", intent: "Fill the pass number", action: { type: "fill", param: "pass_number" }, locators: box, pre: [{ kind: "visible", locators: box }], post: [], risk: "read", repair: "auto" },
      { id: "check_status", intent: "Look up the pass", action: { type: "click" }, locators: btn, pre: [{ kind: "visible", locators: btn }], post: [{ kind: "visible", locators: out }], risk: "read", repair: "auto" },
      { id: "read_status", intent: "Read the pass status", action: { type: "extract" }, locators: out, pre: [], post: [{ kind: "extract", locators: out, as: "pass_status" }], risk: "read", repair: "auto" },
    ],
  });
}

export async function seedHubDemo(log: (s: string) => void = console.log): Promise<void> {
  const handle = await openDb();
  const store = new Store(handle.db);
  const hub = new HubStore(handle.db);
  const blobs = new FsBlobStore(process.env.BLOB_DIR ? p(process.env.BLOB_DIR) : join(DATA, "blobs"));
  const signer = new LocalEd25519Signer(process.env.KEY_DIR ? p(process.env.KEY_DIR) : join(DATA, "keys"));
  const runs = new RunManager({ store, blobs, signer, headless: true, showActions: false, humanSeal: false });
  const service = new HubService(store, hub, runs, false);
  const qa = new QaService(store, hub, blobs);
  try {
    const users = new Map<Login, UserRow>();
    for (const login of DEMO_USERS) users.set(login, await hub.upsertLocalUser(login));
    const demoIds = new Set([...users.values()].map((u) => u.id));
    if ((await hub.listings()).some((l) => demoIds.has(l.authorId))) {
      log("[hub:demo] demo users already published: nothing to do");
      return;
    }
    const sites = await store.listSites();
    const siteBySlug = new Map(sites.map((s) => [s.slug, s]));
    const buspass = siteBySlug.get("buspass");
    if (!buspass) throw new Error("site buspass not found: run the API once (it seeds the demo sites) or pnpm --filter @mcpify/api seed");
    const golden = new Map(loadFixtures().tools.map((t) => [`${sites.find((s) => s.id === t.siteId)?.slug}.${t.name}`, t]));

    // 1. publish (each tool is a new draft first, as if just recorded), then a real health-check dry run
    const toolIds = new Map<string, string>();
    for (const d of DEMO_TOOLS) {
      const draft = draftOf(d, golden, buspass.origin);
      await store.upsertToolVersion(draft);
      await service.publish(users.get(d.author)!, { draftToolId: draft.id, summary: d.summary, tags: d.tags, exampleInputs: d.exampleInputs });
      toolIds.set(d.name, draft.id);
      const health = await service.check(draft.id).catch((e: Error) => ({ status: "unchecked", detail: e.message }));
      log(`[hub:demo] @${d.author} published "${d.title}": health ${health.status}${health.detail ? ` (${health.detail})` : ""}`);
    }

    // 2. a maintainer verifies the tools that passed (local: every user is a maintainer; deployed: HUB_MAINTAINERS)
    const verifier = users.get("meera")!;
    if (isMaintainer(verifier)) {
      for (const name of ["check_pass_status", "track_my_application"]) {
        const id = toolIds.get(name)!;
        if ((await hub.listing(id))?.health.status === "passing") await service.verify(verifier, id).then(() => log(`[hub:demo] verified ${name}`));
      }
    } else log("[hub:demo] meera is not a Hub maintainer here: tools stay in preview (a maintainer can verify them in the Hub)");

    // 3. stars, installs, requests
    for (const [who, name] of STARS) await service.star(users.get(who)!, toolIds.get(name)!, true);
    for (const [who, name] of INSTALLS) await service.install(users.get(who)!, toolIds.get(name)!, true);
    for (const r of REQUESTS) {
      const site = siteBySlug.get(r.site);
      if (site) await service.createRequest(users.get(r.author)!, { siteUrl: site.origin, title: r.title, detail: r.detail });
    }

    // 4. questions, answers, "I need this too", stars on answers, accepted answers
    for (const q of QUESTIONS) {
      const site = q.site ? siteBySlug.get(q.site) : undefined;
      const thread = await qa.ask(users.get(q.author)!, {
        kind: q.kind ?? "question", title: q.title, body: q.body, tags: q.tags,
        ...(q.tool ? { toolId: toolIds.get(q.tool) } : {}), ...(site ? { siteUrl: site.origin } : {}),
      });
      const qid = thread.question.id;
      for (const who of q.wants ?? []) await qa.voteQuestion(users.get(who)!, qid, "want", true);
      for (const a of q.answers) {
        const after = await qa.answer(users.get(a.author)!, qid, a.body);
        const answerId = after.answers.at(-1)!.id;
        for (const who of a.stars ?? []) await qa.starAnswer(users.get(who)!, answerId, true);
        if (a.accepted) await qa.accept(users.get(q.author)!, answerId);
      }
    }
    log(`[hub:demo] done: ${DEMO_USERS.length} users, ${DEMO_TOOLS.length} tools, ${REQUESTS.length} requests, ${QUESTIONS.length} questions (fictional demo data)`);
  } finally {
    await runs.close?.();
    await handle.close();
  }
}

/** True when this file is the entry point (pathToFileURL: also correct on Windows). */
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnv();
  await seedHubDemo();
  process.exit(0);
}
