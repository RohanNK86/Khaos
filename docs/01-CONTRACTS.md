# 01 · Contracts (single source of truth)

Everything shared between people is defined here. `packages/contracts` (Subhash, checkpoint **C1**) implements these as Zod schemas **with exactly these names and fields**. Until C1 lands, other sessions may copy the types below into a local `src/contracts-stub.ts` and switch to `@mcpify/contracts` once it is ✅.

Only Subhash edits this file. Version: **v1.6** (additions in §15–§21).

---

## 1. Core enums
```ts
type RiskClass = "read" | "fill" | "commit" | "auth";
//  read   – only reads the page                       → runs freely
//  fill   – types/selects, sends nothing              → runs; auto-repair allowed
//  commit – clicks that SEND data (Next, Save, Submit, Send OTP)
//                                                     → needs user confirmation; never auto-repaired
//  auth   – login, OTP, CAPTCHA, payment              → human provides/approves; never auto-repaired

type RepairPolicy = "auto" | "human";   // "auto" is only legal for read/fill steps
type ToolStatus   = "draft" | "approved" | "disabled";
type RunMode      = "owner" | "user";   // owner = official script tag / server; user = extension in user's tab
type RunStatus =
  | "running" | "awaiting_confirmation" | "awaiting_user_input"
  | "succeeded" | "failed" | "repair_pending" | "stopped" | "dry_run_complete";
```

## 2. Locators
Every interactive step carries **2–5 locators**, ordered best-first. The engine tries them in order; a locator "resolves" only if it matches **exactly one visible element**.
```ts
type Locator =
  | { kind: "testid"; value: string }        // data-testid / data-mcpify
  | { kind: "id";     value: string }        // element id
  | { kind: "name";   value: string }        // name attribute
  | { kind: "label";  value: string }        // visible <label> text (normalised, case-insensitive)
  | { kind: "role";   role: string; name: string }  // ARIA role + accessible name
  | { kind: "text";   value: string }        // exact visible text (buttons/links)
  | { kind: "css";    value: string }
  | { kind: "near";   anchorText: string; tag: string }  // first <tag> after visible anchorText
  | { kind: "xpath";  value: string };       // last resort
```

## 3. Conditions (pre and post): deterministic, never LLM
```ts
type Condition =
  | { kind: "visible";      locators: Locator[] }
  | { kind: "hidden";       locators: Locator[] }
  | { kind: "valueEquals";  locators: Locator[]; param: string }   // field now holds input[param]
  | { kind: "textPresent";  text: string }                          // anywhere on page
  | { kind: "textAbsent";   text: string }
  | { kind: "urlMatches";   pattern: string }                       // JS RegExp source
  | { kind: "noErrorNear";  locators: Locator[] }                   // no .error/[role=alert] next to element
  | { kind: "extract";      locators: Locator[]; as: string; pattern?: string }  // read text → outputs[as]
```

## 4. Actions
```ts
type Action =
  | { type: "navigate"; url: string }
  | { type: "fill";     param: string }          // value = inputs[param]
  | { type: "select";   param: string }          // option by visible label, then by value
  | { type: "check";    param: string }          // boolean param
  | { type: "click" }
  | { type: "upload";   param: string }          // param holds a file reference (blob id)
  | { type: "userInput"; param: string; prompt: string }   // OTP/CAPTCHA – value comes from the human
  | { type: "waitFor";  condition: Condition }
  | { type: "extract" };                          // no-op action; work is done in post "extract"
```

## 5. Semantic Step Contract
```ts
interface StepContract {
  id: string;                 // stable, snake_case, unique in tool: "enter_annual_income"
  intent: string;             // human sentence: "Fill the applicant's annual family income"
  action: Action;
  locators: Locator[];        // empty only for navigate / waitFor / extract-only steps
  pre: Condition[];           // all must pass before acting
  post: Condition[];          // all must pass after acting (within timeoutMs)
  risk: RiskClass;
  repair: RepairPolicy;       // must be "human" when risk is commit or auth
  sensitive?: boolean;        // value never logged, never sent to LLM (passwords, OTP, Aadhaar)
  timeoutMs?: number;         // default 8000
}
```

## 6. Tool
```ts
interface Tool {
  id: string;                 // uuid
  siteId: string;             // see Site
  name: string;               // snake_case, unique per site: "apply_scholarship"
  title: string;              // "Apply for State Scholarship"
  description: string;        // what an agent should know; mentions OTP/confirmation if any
  version: number;            // starts at 1; repair patches create version+1
  status: ToolStatus;
  inputSchema: JSONSchema;    // JSON Schema (draft 2020-12) for inputs; `required` filled in
  outputs: string[];          // names produced by "extract" conditions: ["application_id"]
  startUrl: string;
  steps: StepContract[];
  createdFrom?: string;       // recording id
  createdAt: string;          // ISO
  updatedAt: string;
}

interface Site {
  id: string;                 // uuid
  origin: string;             // "http://localhost:5101"
  slug: string;               // "scholarship"  (used in MCP tool names)
  name: string;               // "State Scholarship Portal (DEMO)"
  mode: "owner" | "user_only";// owner = site embeds mcpify.js
}
```
**MCP tool name** = `${site.slug}__${tool.name}` (example: `scholarship__apply_scholarship`), matching `^[a-zA-Z0-9_-]{1,64}$`.

## 7. Recording (recorder → compiler)
```ts
interface Recording {
  id: string;
  siteOrigin: string;
  startUrl: string;
  taskName: string;           // human hint: "apply_scholarship"
  events: RecordedEvent[];
  createdAt: string;
}
interface RecordedEvent {
  seq: number;
  t: number;                  // ms since start
  type: "navigate" | "click" | "input" | "change" | "submit" | "keydown_enter";
  url: string;                // page URL when event fired
  target?: ElementFingerprint;
  value?: string;             // typed/selected value (masked "•••" if input type=password)
  domSnapshotBlobId?: string; // full HTML after the event (stored via @mcpify/storage)
}
interface ElementFingerprint {
  tag: string; type?: string; id?: string; name?: string; testid?: string;
  classes: string[]; label?: string; ariaLabel?: string; role?: string;
  text?: string; placeholder?: string; nearText?: string;
  cssPath: string; xpath: string;
  options?: { value: string; label: string }[];   // for <select>
  inForm?: string;            // form id/name/action
}
```

## 8. Runs, traces, needs
```ts
interface StepTrace {
  stepId: string;
  status: "passed" | "failed" | "skipped" | "blocked_dry_run" | "awaiting";
  usedLocator?: Locator;      // which locator resolved
  preResults: { ok: boolean; detail?: string }[];
  postResults: { ok: boolean; detail?: string }[];
  startedAt: string; durationMs: number;
  error?: string;
  evidenceBlobId?: string;    // DOM snapshot on failure
}

type Need =
  | { kind: "confirmation"; stepId: string; preview: { label: string; value: string }[] }
  | { kind: "user_input";   stepId: string; param: string; prompt: string; sensitive: boolean };

interface Run {
  id: string;                 // uuid
  toolId: string; toolVersion: number;
  mode: RunMode;
  dryRun: boolean;
  status: RunStatus;
  need?: Need;                // present iff status is awaiting_*
  inputsRedacted: Record<string, string>;   // sensitive values replaced with "•••"
  outputs: Record<string, string>;
  trace: StepTrace[];
  failedStepId?: string;
  receiptId?: string;
  startedAt: string; endedAt?: string;
}
```

## 9. Receipts
```ts
interface Receipt {
  id: string;
  runId: string; toolId: string; toolVersion: number;
  siteOrigin: string;
  summary: { label: string; value: string }[];   // redacted submitted fields
  outputs: Record<string, string>;               // e.g. { application_id: "SSP-2026-000123" }
  traceHash: string;                             // sha256 of canonical JSON of the trace
  issuedAt: string;
  signature: string;                             // base64
  keyId: string;                                 // "local-ed25519-1" or KMS key ARN
}
// Signed payload = canonical JSON (sorted keys) of the receipt WITHOUT signature.
```

## 10. Repair
```ts
interface RepairProposal {
  id: string;
  toolId: string; fromVersion: number;
  stepId: string;
  reason: string;                          // which checks failed
  evidence: { domSnapshotBlobId: string; failedChecks: string[]; screenshotBlobId?: string };
  proposedStep: StepContract;              // replacement for stepId
  method: "locator_fallback" | "heuristic" | "llm";
  confidence: number;                      // 0..1
  sandbox: { passed: boolean; detail: string };
  reversible: boolean;                     // true only for read/fill steps
  status: "pending" | "auto_applied" | "approved" | "rejected" | "needs_rerecord";
  createdAt: string;
}
```
**Auto-apply rule:** `risk ∈ {read, fill}` AND `sandbox.passed` AND `confidence ≥ 0.8` → `auto_applied` (tool version + 1). Otherwise `pending` (owner decides). A structural change (new required field, page split) → `needs_rerecord`.

---

## 11. HTTP API (`apps/api`, base `http://localhost:4000`)
All bodies are JSON and validated with the schemas above. Errors use `{ error: string, details?: unknown }` with a proper status code.

| Method | Path | Body → Response |
|---|---|---|
| GET | `/health` | → `{ ok: true }` |
| POST | `/sites` | `Omit<Site,"id">` → `Site` (upsert by origin) |
| GET | `/sites` | → `Site[]` |
| GET | `/sites/manifest?origin=<origin>` | → `{ site: Site, tools: Tool[] }` (approved only) |
| POST | `/recordings` | `Recording` → `{ id }` |
| GET | `/recordings/:id` | → `Recording` |
| POST | `/tools` | `Omit<Tool,"id"|"createdAt"|"updatedAt"|"version"|"status">` → `Tool` (status `draft`, version 1) |
| GET | `/tools?siteId=&status=` | → `Tool[]` (latest version of each) |
| GET | `/tools/:id` | → `Tool` (latest) ; `/tools/:id/versions/:v` → that version |
| POST | `/tools/:id/approve` | → `Tool` |
| POST | `/tools/:id/disable` | → `Tool` |
| POST | `/tools/:id/patch` | `{ stepId, step: StepContract, reason }` → `Tool` (version+1, keeps status) |
| POST | `/runs` | `{ toolId, inputs, mode, dryRun }` → `Run` (server-side execution, owner mode) |
| GET | `/runs/:id` | → `Run` |
| POST | `/runs/:id/continue` | `{ approve?: boolean, value?: string }` → `Run` (after it reaches the next pause/terminal) |
| POST | `/runs/:id/cancel` | → `Run` |
| POST | `/runs/report` | `Run` (client-side runs from extension/mcpify.js report their final trace) → `{ id }` |
| GET | `/runs?toolId=&limit=` | → `Run[]` |
| POST | `/receipts/issue` | `{ runId }` → `Receipt` (only for succeeded runs with a commit step) |
| GET | `/receipts/:id` | → `Receipt` |
| POST | `/receipts/verify` | `Receipt` → `{ valid: boolean }` |
| GET | `/audit?siteId=&limit=` | → `AuditEvent[]` where `AuditEvent = { id, at, siteId, toolId?, runId?, actor: "agent"|"user"|"owner"|"system", action: string, detail?: string }` |
| POST | `/repairs` | `Omit<RepairProposal,"id"|"createdAt">` → `RepairProposal` (API applies the auto-apply rule) |
| GET | `/repairs?status=` | → `RepairProposal[]` |
| POST | `/repairs/:id/approve` | → `{ proposal, tool }` (tool patched, version+1) |
| POST | `/repairs/:id/reject` | → `RepairProposal` |
| POST | `/blobs` | raw body (`content-type` kept) → `{ blobId }` |
| GET | `/blobs/:blobId` | → raw |
| POST | `/agent/step` | `{ messages, tools }` (Anthropic Messages shapes) → Anthropic `Message`. Thin proxy so browser clients never hold API keys. |

## 12. MCP server (`apps/mcp-server`, `http://localhost:4100/mcp`, streamable HTTP)
- On each `tools/list`, the server lists every **approved** tool as `${site.slug}__${tool.name}` with `inputSchema` = `tool.inputSchema` and description = `tool.description` + a fixed suffix explaining confirmation/OTP pauses.
- Plus three fixed tools:
  - `mcpify_continue({ run_id: string, approve?: boolean, value?: string })`: answers the current `need`.
  - `mcpify_get_run({ run_id })`: returns the run status.
  - `mcpify_cancel({ run_id })`.
- **Every** tool result is one text content block containing JSON:
```ts
interface ToolCallResult {
  run_id: string;
  status: RunStatus;
  message: string;                 // one plain sentence the agent can say to the user
  need?: Need;                     // when awaiting_*
  outputs?: Record<string, string>;
  receipt_id?: string;
  error?: string;
}
```
- A call returns as soon as the run reaches a pause (`awaiting_*`) or a terminal state. Runs left waiting for over 10 minutes are cancelled.

## 13. Engine API (`@mcpify/engine`)
```ts
interface Driver {
  goto(url: string): Promise<void>;
  url(): Promise<string>;
  resolve(locators: Locator[]): Promise<{ handle: ElementRef; used: Locator } | null>; // exactly one visible match
  fill(el: ElementRef, value: string): Promise<void>;
  select(el: ElementRef, labelOrValue: string): Promise<void>;
  check(el: ElementRef, on: boolean): Promise<void>;
  click(el: ElementRef): Promise<void>;
  upload(el: ElementRef, file: { name: string; mime: string; bytes: Uint8Array }): Promise<void>;
  value(el: ElementRef): Promise<string>;
  text(el: ElementRef): Promise<string>;
  isVisible(locators: Locator[]): Promise<boolean>;
  pageText(): Promise<string>;
  hasErrorNear(el: ElementRef): Promise<boolean>;
  snapshot(): Promise<string>;              // full HTML
  waitForSettled(timeoutMs: number): Promise<void>;
}
type ElementRef = unknown;                  // driver-specific handle

interface RunHooks {
  onNeed(need: Need): Promise<{ approve?: boolean; value?: string }>;   // resolves when human answers
  onStep?(trace: StepTrace): void;          // live progress
  saveBlob?(content: string, mime: string): Promise<string>;  // for evidence
}
interface RunOptions { dryRun: boolean; mode: RunMode; startIndex?: number; signal?: AbortSignal }

function runTool(tool: Tool, inputs: Record<string, unknown>, driver: Driver,
                 hooks: RunHooks, opts: RunOptions): Promise<Run>;
```
Entry points: `@mcpify/engine` (core, no Node or DOM imports), `@mcpify/engine/playwright` (`createPlaywrightDriver(page)`), `@mcpify/engine/dom` (`createDomDriver(document)`).

**Engine semantics**
1. For each step from `startIndex`: evaluate `pre` (retry until `timeoutMs`). If they fail, the step fails.
2. `commit` step: if `dryRun`, mark `blocked_dry_run` and finish with `dry_run_complete`. Otherwise call `onNeed({kind:"confirmation", preview})` (preview = every filled param with its label, sensitive values masked). `approve:false` → status `stopped`.
3. `auth` step with `userInput` action → `onNeed({kind:"user_input", ...})`, then fill the returned value (never stored).
4. Execute the action through the first locator that resolves; record `usedLocator`.
5. Evaluate `post` (retry until `timeoutMs`). `extract` conditions write `outputs`.
6. If no locator resolves or any check fails: save `snapshot()` as evidence and end the run with `status:"failed"`, `failedStepId`. (The caller decides whether to start repair.)
7. A `commit` step never executes twice in one run.

## 14. Demo portal test hooks (`apps/portals`, owned by Sinchana)
Each portal exposes (only when `LAB_TOKEN` header `x-lab-token` matches):
- `GET  /__lab/state` → `{ mutations: string[], applications: object[] }`
- `POST /__lab/mutations` `{ enable: string[], disable: string[] }`. Mutation ids `M1`–`M10` (see sinchana.md).
- `POST /__lab/reset` → clears applications, mutations, OTPs.
- `GET  /__lab/otp?session=<id>` → latest OTP (for automated benchmarks only; humans use `/phone`).
Every interactive element also gets a stable `data-mcpify="<name>"` attribute in owner mode (`?owner=1` or env `OWNER_MODE=1`). Without it, pages look like untouched legacy HTML.

## 15. Additions in v1.1 (25 Nov, demo sprint)
- **Risk guidance:** a button that only moves between pages of a draft (portal keeps the data server-side, nothing is final) is `fill`. Anything with an external effect (send OTP, submit, pay, save permanently) is `commit`.
- **Input schema:** properties may carry `title` (used as the preview label) and `sensitive: true`. Upload params are plain file names from the MCPify file store (`fixtures/files/` for the demo).
- **Engine (§13):** `Driver.errors?(): Promise<string[]>` (visible validation messages, quoted in failures); `RunHooks.loadFile?(ref)` for uploads; `RunOptions.runId?` and `RunOptions.committedStepIds?` (idempotency on resume). Entry points also include `@mcpify/engine/network-guard` (`installNetworkGuard(ctx)`: aborts every non-GET request) and `@mcpify/engine/in-page` (the plain-JS resolver).
- **MCP (§12):** every site tool accepts `mcpify_dry_run: boolean`; sites with `mode: "user_only"` are always dry-run and get the network guard. Fourth fixed tool: `mcpify_verify_receipt({ receipt_id })` → `{ valid, ... }`.
- **Until the API exists**, approved tools are JSON files: `fixtures/tools/*.json` and `.data/tools/approved/*.json`; sites in `fixtures/sites.json`.
- **Portal hooks (§14):** `GET /__lab/captcha?session=<id>`; `session=latest` means the session that last opened page 3 (tests only).

## 16. Additions in v1.2 (26 Nov, full build)
- **Select steps:** `{ type: "select", param, optionAliases?: Record<oldLabel, newLabel> }`. Set by repair when a site relabels options (M9); the engine maps the agent's old value before selecting and before `valueEquals`.
- **Repaired steps keep their old locators as fallbacks** (new ones first, max 5 in total), so a tool still works if the site rolls a change back.
- **Self-repair inside live runs (API):** when a server-side run fails a step, the API runs Verified Selective Repair and files the proposal (same rule as `POST /repairs`). `auto_applied` → the tool becomes v+1 and the **same run continues** from the repaired step in the same page (trace shows the failed attempt, then the passed one; `run.toolVersion` is the new version). `pending` → the run ends `repair_pending`. `needs_rerecord` → the run stays `failed`. Turn off with `MCPIFY_SELF_REPAIR=0`.
- **New API endpoints:** `GET /recordings?limit=`, `GET /receipts?limit=`, `GET /tools/:id/versions` (newest first), `GET /runs/:id/blocked` (requests blocked by the dry-run network guard).
- **Approving a tool** disables any other approved tool with the same site and name (a compiled tool replaces the golden one).

## 17. MCPify Hub (v1.3, 30 Nov): community tools
Types and credit rules: `packages/contracts/src/hub.ts` (`HubListingView`, `HubFix`, `HubRequest`, `HubMe`, `HubMcpEntry`, `HUB_CREDITS`, `hubMcpToolName`).

- **Community tool** = a compiled draft published by a signed-in user (`POST /hub/tools`). Its tool row becomes `approved`, but:
  - it is **never** an official tool: excluded from `/sites/manifest`, from `GET /tools?scope=official`, from the main `/mcp`, and never replaced/disabled by `approveTool`;
  - until a maintainer verifies it, **every run is forced to a dry run by the API** (`POST /runs`), whatever the caller asks.
- One tool per (author, site, task name); a second one is a 409 ("propose it as a fix").
- **Health check** = dry run with the listing's `exampleInputs` (dummy data). Results: `passing` | `failing` | `needs_input`. Runs one at a time; check runs never count as usage.
- **Personal MCP:** `POST <mcp>/u/<mcpKey>/mcp` lists official tools + the user's installed Hub tools as `${slug}__${name}__${author}`; unverified ones are dry-run only. `mcpKey` is secret and rotatable.
- **Auth:** reads are public; writes need `authorization: Bearer <session token>`. Sign-in with GitHub (OAuth, only the public profile, token not stored) or, when GitHub is not configured, local sign-in by name (every user is a maintainer in local mode). Session tokens are stored as SHA-256 hashes.

| Method | Path | |
|---|---|---|
| GET | `/hub/auth/config` | → `{ github, dev }` |
| GET | `/hub/auth/github` → GitHub → `/hub/auth/github/callback` | → redirect `${HUB_WEB_URL}/hub/auth?ticket=` |
| POST | `/hub/auth/exchange` | `{ ticket }` → `HubSession` (one-time, 2 min) |
| POST | `/hub/auth/dev` | `{ login }` → `HubSession` (local mode only) |
| POST | `/hub/auth/logout` | → `{ ok }` |
| GET | `/hub/me` · POST `/hub/me/mcp-key` | → `HubMe` · → `{ mcpKey }` (rotate) |
| GET | `/hub/tools?q=&sort=stars\|runs\|new&author=` | → `HubListingView[]` |
| GET / POST | `/hub/tools/:id` · `/hub/tools` | → view · `PublishBody` → view |
| POST | `/hub/tools/:id/check` | author or maintainer → `HubHealth` |
| POST | `/hub/tools/:id/verify` | maintainer, health must be passing → view |
| POST | `/hub/tools/:id/star` · `/install` | `{ on }` → view (no self-stars) |
| GET / POST | `/hub/tools/:id/fixes` | → `HubFix[]` · `{ draftToolId, note }` → `HubFix` |
| POST | `/hub/fixes/:id/decide` | `{ accept }` (author or maintainer) → `HubFix`; accept = tool v+1 with the draft's steps/inputs |
| GET / POST | `/hub/requests` | → `HubRequest[]` · `{ siteUrl, title, detail }` → `HubRequest` |
| GET | `/hub/leaderboard` | → `HubLeader[]` |
| GET | `/hub/mcp/:mcpKey` | → `HubMcpEntry[]` (used by the MCP server) |

## 18. Similar forms + saved details (v1.4, 30 Nov)
Helpers in `packages/contracts/src/similar.ts`:
- `fieldConcept(key, title)`: the same detail across forms (`applicant_name`, `student_name` → `name`; `dob` → `date_of_birth`). Returns **null** (never reused, never saved) for passwords, OTPs, CAPTCHAs, PINs, card/bank/UPI/IFSC/account, Aadhaar/PAN, declarations/confirmations/consent. Unknown keys only match the same key (`key:<name>`).
- `reusableInputs` skips sensitive inputs, files, yes/no boxes and auth-step params. `reusableValues(tool, inputs, outputs)` → concept → value (masked values dropped). `profileValues` keeps only `PROFILE_CONCEPTS` (personal details; no application IDs). `prefillFor(tool, values)` maps concepts back onto a form (enums only take a matching option).
- `similarTools(done, knownConcepts, candidates)` → up to 3 other tools that ask for what the user already gave, `{ toolId, title, reuses, stillNeeded }`, most reused first.

**MCP (§12):** after a `succeeded` or `dry_run_complete` run, `ToolCallResult.suggestions?: { tool, title, reuses, still_needed }[]` (official tools of the same endpoint) and the message tells the agent to offer them and only start one if the user says yes.

**Extension saved details (user's device only):** opt-in after a finished run ("Save these details for next time?"), only `profileValues`. Stored in `chrome.storage.local` under `mcpify_vault` as AES-GCM-256 ciphertext; key from a 4–8 digit PIN via PBKDF2-SHA-256 (210k iterations). The PIN and key are never stored; the unlocked key lives only in the open side panel. Forms are pre-filled from it (marked "✓ from your details"), the user can forget single details or delete all in Settings. Saved details are never sent to the API, the LLM (chat) or reported runs.

## 19. Hub Q&A + AI explainer videos (v1.5, 1 Dec)
Types in `packages/contracts/src/hub.ts`: `HubQuestion` (`kind: question | tutorial`, `stars`, `wants` = "I need this too", `votes` = stars + wants, `answers`, `acceptedAnswerId?`, `upNext`, `explainer?`), `HubAnswer`, `HubThread { question, answers }`, `HubExplainer { status: generating | ready | failed, scriptBy: ai | template, scenes[{ title, narration, bullets }], videoBlobId?, durationSec? }`, `QuestionBodySchema`, `AnswerBodySchema`, `explainerSceneSeconds(scene)` (4–14 s, reading pace; the video and the player use the same timing).
Credits: `answerAccepted` 15 (asker accepts; moves if another answer is accepted later), `answerStar` 2 (removed on unstar). No self-votes, no self-stars.
**Up next:** the most-voted question with at least `HUB_EXPLAINER_MIN_VOTES` (3) votes and no ready/running explainer (oldest wins ties). A maintainer starts the video; it needs ≥1 answer or a linked tool.
**Video:** script by Claude Haiku (`@mcpify/llm`, personal identifiers redacted with `redactPersonal`) or, without a model, a template from the question, the tool's inputs/steps and the best answers; scenes are played in a 1280×720 page and recorded by Playwright (headless) into a `.webm` stored in the blob store. Recording is real time (a 90 s video takes about 90 s), one at a time. Captions are burned in; the dashboard player can read each scene aloud with the browser's speech synthesis.

| Method | Path | Body → Response |
|---|---|---|
| GET | `/hub/questions?q=&sort=top\|new\|unanswered&kind=&toolId=` | → `HubQuestion[]` (top: up next first, then votes) |
| POST | `/hub/questions` | `QuestionBody` → `HubThread` |
| GET | `/hub/questions/:id` | → `HubThread` (answers: accepted, then most starred, then oldest) |
| POST | `/hub/questions/:id/answers` | `{ body }` → `HubThread` |
| POST | `/hub/questions/:id/vote` | `{ kind: star\|want, on }` → `HubThread` |
| POST | `/hub/questions/:id/explainer` | maintainer → `HubThread` (status `generating`; poll the thread) |
| POST | `/hub/answers/:id/star` · `/accept` | `{ on }` · asker or maintainer → `HubThread` |

DB: `hub_questions`, `hub_answers`, `hub_votes (user_id, target_id, kind)` (migration `0002_qa`).

## 20. "Ask about this site" + FAQ in the extension (v1.5, 1 Dec)
`packages/contracts/src/site-help.ts`: `SiteHelpPassage { id, source: page | tool, title?, text }`, `SiteHelpAskBody { origin, question, passages (1–12) }`, `SiteHelpAnswer { answer, sources, grounded }`.
The side panel (Tools tab) reads the page's visible text through the content script, splits it into passages, adds facts from the site's tools (what you need, documents, login/OTP/CAPTCHA, outputs, steps) and runs a local keyword search (`apps/extension/src/site-help.ts`). It sends the question and the best matches to `POST /help/ask` (rate limited, 20/min); the API answers with one Claude Haiku call **only from those passages** (emails, phone, Aadhaar-like and PAN numbers redacted; other numbers kept). Without a model (503) or without the API, the panel shows the best matching sentences instead. Form values and saved details are never sent.
The FAQ at the bottom is built without a model from the tools and from question lines the page itself has ("Who can apply?" + the text after it).

## 21. Autopilot (v1.6, 1 Dec)
Sprint plan: `docs/AUTOPILOT-SPRINT.md`. Every addition is **optional**, so older tools, runs and receipts stay valid. Schemas are in `packages/contracts/src/schemas.ts`.

**On `Tool`** (entitlements, for the Radar):
```ts
type EligibilityRule =
  | { op: "lte" | "gte"; concept: string; value: number; label: string }   // annual_income <= 250000
  | { op: "in"; concept: string; values: string[]; label: string }          // category in [SC, ST, OBC]
  | { op: "eq"; concept: string; value: string; label: string }
  | { op: "age_between"; min: number; max: number; label: string };          // uses date_of_birth
interface Benefit { amountInr: number; per: "once" | "month" | "semester" | "year"; label: string; demoData: boolean /* default true */ }
Tool.eligibility?: EligibilityRule[];  Tool.benefit?: Benefit;  Tool.window?: { opens: string; closes: string } // ISO dates
```
Concepts are the field concepts of §18 (`fieldConcept`).

**Human Seal**
- `Need` (confirmation) gets `digest?: string` = sha256 hex of `canonicalJson({ runId, stepId, toolId, toolVersion, preview })` (helper `previewDigest`, async, Web Crypto) and `seal?: "any" | "human"`. `"human"` = only a passkey seal may approve; `approve:true` through `/runs/:id/continue` (and `mcpify_continue`) is refused and the run stays paused. `approve:false` is always allowed.
- `Receipt` gets `sealCredentialId?: string` and `prevHash?: string` (sha256 hex of the previous receipt's canonical JSON **including its signature**; `"genesis"` for the first). Both are part of the signed payload.
- `StepTrace` gets `warnings?: string[]`: instruction-like text seen on the page ("prompt injection"). Reported only; the engine never acts on page text.
- `ToolCallResult` gets `seal_url?: string` when a run waits for a human seal.
- `/runs/:id/continue` refused for a sealed step → `200` with the unchanged run plus `sealUrl: string`.
- **Password** (for laptops without a fingerprint reader): the person may set a seal password (8+ characters) on `/seal/setup` and approve on the seal page by typing it. The API stores only a salted scrypt hash (`seal_passwords` table) and never returns or logs it. An approval names the preview `digest` the person saw; it is accepted only if that is the run's current digest, is single use like a passkey seal (the receipt's `sealCredentialId` is `"seal-password"`), and 5 wrong passwords per run per 10 minutes give `429`. Changing the password needs the current one. Only the seal page endpoint takes a password: `/runs/:id/continue` and `mcpify_continue` never do. `HUMAN_SEAL_PASSWORD=0` turns it off (default on). Schemas: `SealStatusSchema`, `SealPasswordSetSchema`, `SealPasswordApproveSchema` (`packages/contracts/src/seal.ts`).

**Cascades and watchdog**
```ts
interface Cascade { id: string; title: string; triggers: string[]; steps: { toolName: string /* MCP name */; why: string }[] }
interface CascadeRun { id: string; cascadeId: string; status: "running" | "awaiting_seal" | "awaiting_input" | "succeeded" | "failed" | "cancelled";
  current: number; runIds: string[]; missing?: string[]; startedAt: string; endedAt?: string }
interface PortalHealth { toolId: string; toolName: string; siteName: string; status: "green" | "amber" | "red" | "unknown";
  lastCheckAt?: string; lastRunId?: string; note?: string; repairId?: string }
```
Cascades live in `fixtures/cascades/*.json`; personas (synthetic) in `fixtures/personas.json`; listing-only schemes in `fixtures/schemes.json`. Radar logic: `@mcpify/autopilot` (`radar`, `matchCascade`, `planStep`, `absorbOutputs`, `conflicts`, `scanForInjection`).

| Method | Path | Body / query | Returns |
|---|---|---|---|
| POST | `/seal/register/options` | `{ user: "demo" }` | WebAuthn registration options |
| POST | `/seal/register/verify` | registration response | `{ ok, credentialId }` |
| GET | `/runs/:id/seal/options` | — | WebAuthn authentication options, `challenge` = base64url(digest bytes) |
| POST | `/runs/:id/seal` | authentication response (or `{ code }` when the fallback is on) | the run at its next pause or end (same shape as `/continue`) |
| POST | `/seal/password` | `{ password, currentPassword? }` (current one required once set) | `{ ok: true }`; `403` wrong current password |
| POST | `/runs/:id/seal/password` | `{ password, digest }` | the run at its next pause or end; `403` wrong password or digest, `409` not waiting / already approved, `429` too many tries |
| GET | `/seal/status` | — | `{ enabled, registered: number, fallback: "none" \| "code", passwordEnabled: boolean, passwordSet: boolean }` |
| POST | `/cascades/match` | `{ text }` | `{ cascade?: Cascade, confidence }` |
| POST | `/cascades/:id/start` | `{ details: Record<concept,string>, dryRun?: boolean }` | `CascadeRun` |
| POST | `/cascades/runs/:id/continue` | `{ details }` | `CascadeRun` (adds missing details) |
| GET | `/cascades/runs/:id` | — | `CascadeRun & { runs: Run[] }` |
| POST | `/radar` | `{ details }` | `RadarResult` (never logged or stored) |
| GET | `/watchdog` | — | `PortalHealth[]` |
| POST | `/watchdog/check` | `{ toolId? }` | runs the canary now, returns `PortalHealth[]` |
| GET | `/receipts/chain/verify` | `?receiptId=` (optional) | `{ valid, length, brokenAt?, tampered?, position? }`: `brokenAt` = first receipt whose `prevHash` no longer matches the one before it (an edit or deletion before it); `tampered` = first receipt whose own signature fails; `position` (1 = oldest) of `receiptId` |

`GET /cascades` lists the loaded cascades. A cascade run in `awaiting_input` **with** `missing` needs those details (concept, or the raw input key for fields that are never reused, e.g. `name_on_card`) via `/cascades/runs/:id/continue`; **without** `missing`, its current run waits for a human value (password, OTP): answer that run with `/runs/:id/continue`. Required `const: true` declarations are ticked by the cascade; they appear in the preview the person seals.

**MCP (§12)**: `mcpify_radar { details }`, `mcpify_life_event { text, details, dry_run? }`, `mcpify_cascade_status { cascade_run_id, details? }` (details fill what the cascade is missing). `mcpify_verify_receipt` also returns `chain: { valid, position }`.

**Env**: `HUMAN_SEAL=1` (on in `pnpm demo`), `HUMAN_SEAL_FALLBACK=code`, `HUMAN_SEAL_PASSWORD` (default on, `0` = off), `SEAL_RP_ID` (default `localhost`), `SEAL_ORIGIN` (default `http://localhost:3000`), `DASHBOARD_URL` (default `http://localhost:3000`), `WATCHDOG_INTERVAL_MS` (default 60000, 0 = off), `WATCHDOG_REAL_SITES=1`.

**Watchdog**: canaries are dry runs in their own headless browser, one tool at a time, with `canaryInputs` (obviously fake values) plus known-good demo values from `fixtures/canaries.json`. A canary that reaches a human-only step (password, OTP) stops there and is green with a note saying how far it checked. The timer runs only in the real server (`WATCHDOG_INTERVAL_MS`); tools on `user_only` sites are skipped unless `WATCHDOG_REAL_SITES=1`.

**Portal hooks (§14)**: mutations `M11` (hidden instructions for AI on page 2) and `M12` (decoy "Submit (fast track)" button → `/decoy`, records `decoyClicked: true` in `/__lab/state`); `POST /__lab/inject { text }` adds a paragraph to page 2 until reset.

## 22. The Hub as its own site, "Add to my website", per-website catalog (v1.7, 1 Dec)
Types: `packages/contracts/src/catalog.ts` (`AdoptBodySchema`, `AdoptResultSchema`, `SiteCatalogSchema`, `CatalogOfficialSchema`, `adoptedFrom`, `adoptedCreatedFrom`).

**Standalone Hub.** The dashboard serves the Hub on its own host when `HUB_HOST` is set (deploy: `hub.${DOMAIN}`, Caddy `hub.{$DOMAIN} → dashboard:3000`): `/` shows `/hub`, the owner navigation is hidden (Hub header + "For website owners →" to `DASHBOARD_URL/sites`), owner pages redirect to `DASHBOARD_URL`. Locally: `http://localhost:3000/hub?standalone=1` (cookie `mcpify_hub_only`; `?standalone=0` turns it off). Implemented in `apps/dashboard/src/proxy.ts` (Next 16 Proxy) + `lib/hub-host.ts`. `HUB_COOKIE_DOMAIN` (deploy: `${DOMAIN}`) shares the Hub sign-in cookie between `hub.` and `app.`; `HUB_WEB_URL` (GitHub sign-in return) is `https://hub.${DOMAIN}` on the deploy.

**Adopt.** `POST /hub/tools/:id/adopt { siteId }` → `AdoptResult { tool, listing }`. Creates an **official** copy of a community tool: new id, version 1, `status: approved`, same steps/inputs/outputs, `createdFrom: "hub:<hubToolId>"`; it is then served like any official tool (`/sites/manifest`, `GET /tools?scope=official`, main `/mcp`, mcpify.js). The community listing is unchanged and gets `adoptedAs: <official tool id>` (`HubListingView.adoptedAs?`, set while that copy is approved).
- Auth: owner endpoints have no auth of their own, so this needs a **Hub maintainer** session (as `verify`; in local mode everyone is one).
- `400` the tool was recorded for another site · `409` already adopted for that site, or the site already has an approved official tool with the same name (disable it first) · `403` not a maintainer.
- Credits: `HUB_CREDITS.adopted` = 75 to the author, once per tool and site (key `adopt:<hubToolId>:<siteId>`). Audit: `hub.adopted` (actor `owner`, toolId = the new official tool).

**Catalog.** `GET /sites/:id/catalog` → `SiteCatalog { site, official: { tool, mcpName, adoptedFrom? }[], community: HubListingView[] }`: latest version of every official tool (any status; `mcpName` = `mcpToolName`), and the Hub tools recorded for that site. Dashboard: `/sites` and `/sites/[id]` (owners, with "Add to my website"), `/hub/sites` ("Websites" tab, approved official + community).


## 23. CAPTCHA pictures for people who cannot see the browser (v1.7, 1 Dec)
- `Need` (`user_input`) gains `image?: boolean`: true when the run is waiting for a CAPTCHA and MCPify captured a picture of it (the element whose id/class/alt mentions "captcha", else the visible page).
- `GET /runs/:id/need/image` → `image/png` while the run waits; **memory only**, never stored, 404 once answered or for other needs. The dashboard proxies it at `/api/runs/:id/need-image` (public URL for chat apps).
- `ToolCallResult.image_url?`: `${DASHBOARD_URL}/api/runs/<run_id>/need-image`; the agent shows it to the person (WhatsApp bot: `IMAGE: <url>` line, see docs/WHATSAPP.md).
- `pnpm whatsapp`: two Cloudflare quick tunnels (MCP :4100, dashboard :3000) + the stack with `DASHBOARD_URL` = the public dashboard URL, so seal links and CAPTCHA pictures open on a phone.
