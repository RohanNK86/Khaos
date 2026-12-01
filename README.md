# MCPify

**An MCP builder for legacy websites. Build your site for humans; MCPify makes it agent-ready.**

> Team **khaos** · wHACKiest 2026 · Track 2: *Beyond the Browser*
> Status: 🚧 10-day buildathon in progress. Everything below describes the design we are building; performance numbers will be added only after we measure them.

---

<!-- whackiest:begin glance -->
## At a glance

| | |
|---|---|
| **Category** | Web application · AI / ML · Developer tool |
| **Languages** | TypeScript (92%), JavaScript (5%) |
| **Key technologies** | TypeScript, Vitest, WebAuthn (passkeys), Drizzle ORM, Fastify, Playwright, PostgreSQL, Zod |
| **Runtime** | Node.js 22 |
| **Components** | 16 workspace packages |
| **Tests** | 65 test files (Vitest, Playwright) |
| **Problem statement** | `README.md#problem` |
<!-- whackiest:end glance -->

## The problem

Most of the web was built only for humans. Government portals, university systems, insurance and enterprise intranets usually have **no API and no MCP server**, so AI agents cannot use them reliably.

Today an agent has two bad options:

| Option | What goes wrong |
|---|---|
| **Computer-use agents** (screenshot → think → click) | One screenshot and one model call **per step**: slow, expensive, and prone to misclicks on long forms |
| **Scrapers / unofficial wrappers** | Blocked by anti-bot defences, break the site's Terms of Service, and fail silently when the page changes |
| **Official integration** | Slow. India's UMANG platform has integrated **2,132 services** (NeGD, March 2025) since its 2017 launch |

The cost is highest for people who most need help:

- India has **958 million** people online, **548 million** of them rural (IAMAI–Kantar, *Internet in India 2025*).
- Yet only **24.2%** of rural men and **15.9%** of rural women aged 15–24 can send an email with an attachment (NSS 78th Round, 2020–21).
- **5.67 lakh** Common Services Centres exist largely so that someone else fills online forms for citizens (PIB / MeitY, Oct 2025), across **22** scheduled languages on portals that are mostly English-first.

AI agents could close this gap, but only if websites become something agents can use safely.

## The solution

MCPify turns a task on any legacy website into **verified MCP tools** that any AI agent can call, without screenshots and without guessing.

| | |
|---|---|
| **1** recording | A person (site owner or volunteer) does the task once |
| **8**-part step contracts | MCPify compiles the recording into **Semantic Step Contracts** |
| **1** script tag | The site owner publishes the tools with no backend changes |
| **0** model calls per routine step | Agents run the tool as verified code (design target) |

**Creating** a tool takes minutes, once. **Using** it takes seconds, every time.

### Two modes

- **Owner mode (official):** the website owner adds one `<script>` tag. The site exposes approved tools through **WebMCP** (`navigator.modelContext`) in the page, and through a remote **MCP server** for any agent. No anti-bot or ToS conflict, because the site itself offers the tools.
- **User mode (for sites that have not joined yet):** the MCPify Chrome extension runs the same tools **inside the user's own logged-in tab**, only with consent and while the user is present. No credentials leave the browser.

## How it works

```mermaid
flowchart LR
  subgraph L1["01 · Learn + compile (once per task)"]
    A[Demonstration] --> B[Playwright recorder] --> C[Compiler<br/>Claude Haiku 5.5 on Bedrock] --> D[Semantic Step Contracts] --> E[Versioned registry]
  end
  subgraph L2["02 · Verified execution (every agent call)"]
    F[Agent / voice client] --> G[MCP / WebMCP tool call] --> H[Consent + preview] --> I[Check → Execute → Verify] --> J[OTP · review · submit · receipt]
  end
  subgraph L3["03 · Verified selective repair (only on failure)"]
    K[Freeze failed step] --> M[Collect evidence] --> N[Propose fix] --> O[Sandbox test] --> P{Verified and<br/>reversible?}
    P -- yes --> Q[Versioned patch]
    P -- no --> R[Stop safely, human review]
  end
  E -- load contract --> I
  I -- step contract fails --> K
  Q --> E
```

### Semantic Step Contracts

Each step of a tool is a contract, not just a recorded click:

```json
{
  "step": "enter_annual_income",
  "intent": "Fill the applicant's annual family income",
  "param": "annual_income",
  "locators": ["label:Annual Income", "#txtIncome", "near:'Income Details'"],
  "pre": "Income section is visible",
  "post": "Field shows the entered value; no validation error",
  "risk": "fill",
  "repair": "auto_allowed",
  "evidence": "trace + signed receipt"
}
```

### Risk-aware execution

| Risk class | Rule |
|---|---|
| `read` | Runs freely |
| `fill` | Runs; automatic repair allowed |
| `commit` (Next, Save, Submit) | Needs the user's review and confirmation |
| `auth` / irreversible (login, OTP, payment) | Human only; **never** automatically repaired |

**Dry-run mode** blocks every `commit` step and, at the network level, every request that would send data. We use it to demonstrate on real government websites without submitting anything.

### Verified selective repair

When a website changes, MCPify does not re-learn the whole site. It freezes only the broken step, collects evidence (current DOM and the step's intent), proposes a fix, replays it in a sandbox and checks the postcondition. A fix is applied as a versioned patch only if it is **verified and reversible**; otherwise the tool stops and asks a human.

## Run it

```bash
corepack enable && pnpm install
pnpm --filter @mcpify/portals exec playwright install chromium
docker compose up -d          # Postgres
pnpm demo                     # builds mcpify.js + extension, then API :4000, portals :5101-5103, MCP server :4100
pnpm --filter @mcpify/dashboard dev    # owner dashboard :3000 (optional)
```
| URL | What |
|---|---|
| http://localhost:4100 | live run view (every step: check → do → verify) |
| http://localhost:4100/mcp | MCP endpoint (Claude Code in this repo picks it up from `.mcp.json`) |
| http://localhost:3000 | owner dashboard: tools, runs, repairs, receipts, audit |
| http://localhost:5101 / 5102 / 5103 | demo portals (scholarship, fees, bus pass); `/phone` shows OTPs, `/__lab` changes the layout live |

Make a new tool: `pnpm --filter @mcpify/recorder record --site scholarship --task <name>` → `pnpm --filter @mcpify/compiler compile --recording <file>` → `pnpm --filter @mcpify/mcp-server approve <draft.json>`.
Chrome extension: `pnpm build:web`, then load `apps/extension/dist` unpacked. Benchmarks: `pnpm --filter @mcpify/bench bench` (results in `bench/results/summary.md`).
Tests: `pnpm test` (Postgres must be running). Status of every part: `docs/STATUS.md`.

## Tech stack

| Layer | Tools |
|---|---|
| Experience | Chrome extension (user mode), Next.js owner dashboard on AWS Amplify |
| Agent interface | **MCP server** (remote, for any agent) · **WebMCP** (in-page tools; MCP-B polyfill until browsers ship it) |
| Intelligence | Claude Haiku 5.5 on Amazon Bedrock (compile + repair) · ElevenLabs Agents / Sarvam (Kannada and Hindi voice client that calls our MCP tools) |
| Automation | Playwright recorder · Verified engine (check → execute → verify) on AWS Fargate |
| Data and cloud | RDS PostgreSQL + S3 (registry, audit log, traces) · AWS KMS (signed receipts) · .xyz domains |

## Demo plan

- **2–3 demo portals we build and own:** owner mode, full submit, live self-repair when a judge changes the layout.
- **2–3 real government websites:** user mode in **dry-run**, with zero data sent.
- **Benchmarks:** MCPify vs a computer-use agent on time per task and model calls per task, 20+ runs per flow, and repair rate across 10 deliberate layout changes.

## Responsible use

- Never stores passwords or OTPs; the user enters their own OTP and solves any CAPTCHA themselves.
- No submission without the user's review and confirmation; every action produces a receipt and an audit entry.
- Never automates login, OTP or payment steps without a human.
- Real third-party sites are used only in dry-run, at human pace, and only where their terms allow it.

<!-- whackiest:begin architecture -->
## Architecture

Internal dependencies between workspace packages (arrow = "imports"). `@mcpify/contracts` is imported by almost every package, so it is left out of the graph.

```mermaid
flowchart LR
  subgraph apps
    _mcpify_api["api"]
    _mcpify_dashboard["dashboard"]
    _mcpify_extension["extension"]
    _mcpify_mcp_server["mcp-server"]
    _mcpify_portals["portals"]
    _mcpify_recorder["recorder"]
    _mcpify_voice["voice"]
  end
  subgraph bench
    _mcpify_bench["bench"]
  end
  subgraph packages
    _mcpify_agent_ready["agent-ready"]
    _mcpify_autopilot["autopilot"]
    _mcpify_compiler["compiler"]
    _mcpify_contracts["contracts"]
    _mcpify_engine["engine"]
    _mcpify_llm["llm"]
    _mcpify_repair["repair"]
    _mcpify_storage["storage"]
  end
  _mcpify_api --> _mcpify_autopilot
  _mcpify_api --> _mcpify_engine
  _mcpify_api --> _mcpify_llm
  _mcpify_api --> _mcpify_repair
  _mcpify_api --> _mcpify_storage
  _mcpify_api --> _mcpify_portals
  _mcpify_dashboard --> _mcpify_autopilot
  _mcpify_extension --> _mcpify_autopilot
  _mcpify_extension --> _mcpify_engine
  _mcpify_extension --> _mcpify_portals
  _mcpify_mcp_server --> _mcpify_storage
  _mcpify_mcp_server --> _mcpify_portals
  _mcpify_mcp_server --> _mcpify_api
  _mcpify_recorder --> _mcpify_engine
  _mcpify_recorder --> _mcpify_storage
  _mcpify_bench --> _mcpify_engine
  _mcpify_bench --> _mcpify_portals
  _mcpify_bench --> _mcpify_storage
  _mcpify_bench --> _mcpify_api
  _mcpify_bench --> _mcpify_mcp_server
  _mcpify_agent_ready --> _mcpify_engine
  _mcpify_agent_ready --> _mcpify_portals
  _mcpify_compiler --> _mcpify_engine
  _mcpify_compiler --> _mcpify_llm
  _mcpify_compiler --> _mcpify_recorder
  _mcpify_compiler --> _mcpify_portals
  _mcpify_engine --> _mcpify_autopilot
  _mcpify_engine --> _mcpify_portals
  _mcpify_repair --> _mcpify_engine
  _mcpify_repair --> _mcpify_llm
  _mcpify_repair --> _mcpify_portals
```

| Component | Path | What it does |
|---|---|---|
| **@mcpify/api** | `apps/api` | Fastify 5 + Drizzle (Postgres) API at `http://localhost:4000` (env `API_PORT`). Implements every endpoint of `docs/01-CONTRACTS.md` §11, runs tools server-side (Playwright), issues signed receipts, and proxies agent steps to Claude. |
| **@mcpify/dashboard** | `apps/dashboard` | — |
| **@mcpify/extension** | `apps/extension` | MCPify in the user's own tab (Chrome MV3) |
| **@mcpify/mcp-server** | `apps/mcp-server` | Remote MCP server (streamable HTTP, stateless) at `http://localhost:4100/mcp` (env `MCP_PORT`), plus a **live run view** at `http://localhost:4100/`. It is a thin client of the MCPify API (`API_URL`, default `http://localhost:4000`, see `apps/api`): the API owns tools, runs,… |
| **@mcpify/portals** | `apps/portals` | Demo portals |
| **@mcpify/recorder** | `apps/recorder` | Record a task once |
| **@mcpify/voice** | `apps/voice` | Sahayak voice client (C13 prep) |
| **@mcpify/bench** | `bench` | Everything runs in-process on random ports: the 3 demo portals, the API (scratch database `mcpify_bench`), the MCP server, and a real MCP client. Each flow: tool call → the bench answers every pause like a person would (approve; OTP from the portal's phone; CAPTCHA; demo… |
| **@mcpify/agent-ready** | `packages/agent-ready` | mcpify.js, the one script tag |
| **@mcpify/autopilot** | `packages/autopilot` | — |
| **@mcpify/compiler** | `packages/compiler` | Recording → draft Tool (Semantic Step Contracts) |
| **@mcpify/contracts** | `packages/contracts` | Zod schemas and types for everything in `docs/01-CONTRACTS.md`. |
| **@mcpify/engine** | `packages/engine` | The verified engine |
| **@mcpify/llm** | `packages/llm` | The only place that calls Claude (Claude Haiku 5.5). `LLM_PROVIDER=bedrock` (default; Mantle client, `AWS_REGION`, `BEDROCK_MODEL_ID`) or `anthropic` (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL_ID`). |
| **@mcpify/repair** | `packages/repair` | Verified Selective Repair (C12) |
| **@mcpify/storage** | `packages/storage` | — |
<!-- whackiest:end architecture -->

<!-- whackiest:begin configuration -->
## Configuration

Set these in `.env` (template: `.env.example`):

| Variable | Notes |
|---|---|
| `DATABASE_URL` |  |
| `API_URL` |  |
| `API_PORT` |  |
| `MCP_PORT` |  |
| `MCP_HOST` | deployment: 0.0.0.0 |
| `MCP_ALLOWED_HOSTS` | deployment: mcp.<domain> |
| `HEADLESS` | 1 = run server-side Chromium without a window |
| `MCP_URL` |  |
| `LLM_PROVIDER` | bedrock \| anthropic |
| `AWS_REGION` |  |
| `BEDROCK_MODEL_ID` |  |
| `ANTHROPIC_MODEL_ID` |  |
| `ANTHROPIC_API_KEY` | only if LLM_PROVIDER=anthropic |
| `BLOB_DIR` | local blob store; S3 in prod |
| `S3_BUCKET` |  |
| `SIGNER` | local \| kms |
| `KMS_KEY_ID` |  |
| `LAB_TOKEN` | Layout Lab admin token for demo portals |
| `ELEVENLABS_API_KEY` | voice: lets MCPify create/update the ElevenLabs agent |
| `ELEVENLABS_AGENT_ID` |  |
| `PUBLIC_MCP_URL` | https URL of the MCP server for ElevenLabs |
| `DOMAIN` | e.g. mcpify.xyz (deployment only) |
| `POSTGRES_PASSWORD` | change in production |
| `GITHUB_CLIENT_ID` | GitHub OAuth app (callback: <PUBLIC_API_URL>/hub/auth/github/callback) |
| `GITHUB_CLIENT_SECRET` |  |
| `HUB_MAINTAINERS` | comma-separated GitHub logins allowed to verify tools |
| `PUBLIC_API_URL` | the API as browsers see it (GitHub redirect) |
| `HUB_WEB_URL` | the dashboard as browsers see it |
| `HUB_HOST` | Hub as its own site (01-CONTRACTS §22). Empty locally: use http://localhost:3000/hub?standalone=1 |
| `HUB_COOKIE_DOMAIN` |  |
| `HUMAN_SEAL` | commit steps need the person's passkey (default on for the real API server) |
| `HUMAN_SEAL_FALLBACK` | code = 6-digit fallback on laptops without Touch ID / Windows Hello (not a passkey) |
| `SEAL_RP_ID` | WebAuthn relying party (the dashboard's host) |
| `SEAL_ORIGIN` | the dashboard origin that shows the seal page |
| `DASHBOARD_URL` |  |
| `WATCHDOG_INTERVAL_MS` | canary dry runs of every approved tool (0 = off) |
| `WATCHDOG_REAL_SITES` | 1 = also canary tools on real third-party sites (dry run only) |
| `LLM_DAILY_CALL_LIMIT` | Public deployments: daily cap on Claude calls (0/empty = none); HUB_DEV_LOGIN=0 turns off sign-in by name |
<!-- whackiest:end configuration -->

<!-- whackiest:begin deployment -->
## Deployment

Deployment assets: `Dockerfile`, `docker-compose`, `infra/`.
<!-- whackiest:end deployment -->

<!-- whackiest:begin testing -->
## Testing

65 test files using Vitest, Playwright.

```bash
pnpm test
```
<!-- whackiest:end testing -->

<!-- whackiest:begin models -->
## Models

**Providers / frameworks:** Claude API (Anthropic SDK), Amazon Bedrock

**Model identifiers referenced in code:** `claude-haiku-5-5`, `anthropic.claude-haiku-5-5`, `llamaindex`
<!-- whackiest:end models -->

<!-- whackiest:begin evaluation -->
## Evaluation metrics

Evaluation code lives in `bench/`.

**Metrics tracked:** model calls, p50, p95

**Run:** `pnpm smoke:autopilot`
<!-- whackiest:end evaluation -->

<!-- whackiest:begin commands -->
## Commands

| Command | Runs |
|---|---|
| `pnpm typecheck` | `pnpm -r typecheck` |
| `pnpm test` | `pnpm -r test` |
| `pnpm build` | `pnpm -r build` |
| `pnpm format` | `prettier --write .` |
| `pnpm portal` | `pnpm --filter @mcpify/portals dev` |
| `pnpm mcp` | `pnpm --filter @mcpify/mcp-server dev` |
| `pnpm demo` | `pnpm build:web && pnpm --parallel --filter @mcpify/api --filter @mcpify/portals --filter …` |
| `pnpm api` | `pnpm --filter @mcpify/api dev` |
| `pnpm build:web` | `pnpm --filter @mcpify/agent-ready build && pnpm --filter @mcpify/extension build` |
| `pnpm tunnel` | `cloudflared tunnel --url http://localhost:4100 --http-host-header localhost:4100` |
| `pnpm whatsapp` | `node scripts/whatsapp.mjs` |
| `pnpm telegram` | `node scripts/whatsapp.mjs` |
| `pnpm voice:up` | `pnpm --filter @mcpify/voice voice:up` |
| `pnpm demo:all` | `pnpm build:web && pnpm --parallel --filter @mcpify/api --filter @mcpify/portals --filter …` |
| `pnpm demo:reset` | `pnpm --filter @mcpify/api demo:reset` |
| `pnpm smoke:autopilot` | `tsx scripts/autopilot-smoke.ts` |
| `pnpm hooks:install` | `node tools/whackiest/commit.mjs install` |
| `pnpm commit:suggest` | `node tools/whackiest/commit.mjs suggest` |
| `pnpm readme:generate` | `node tools/whackiest/readme.mjs` |
| `pnpm test:whackiest` | `node --test "tools/whackiest/test/*.test.mjs"` |
<!-- whackiest:end commands -->

<!-- whackiest:begin integrations -->
## Integrations

- **Model Context Protocol**: exposes tools to any MCP client (Claude, IDEs, agents)
- **MCP client config**: `.mcp.json` registers the local server
- **WebMCP**: tools registered in-page via `navigator.modelContext`
- **Chrome extension**: Manifest V3 browser extension
- **WhatsApp**: bot / messaging entry point
- **ElevenLabs**: voice agent
- **Amazon Bedrock**: Claude via AWS
- **GitHub Actions**: `ci.yml`, `readme.yml`
- **Webhooks**: incoming/outgoing HTTP callbacks
<!-- whackiest:end integrations -->

<!-- whackiest:begin structure -->
## Project structure

```text
apps/
├── api
├── dashboard
├── extension
├── mcp-server
├── portals
├── recorder
└── voice
bench/
├── real-site
├── results
└── src
docs/
├── requests
└── team
fixtures/
├── cascades
├── files
└── tools
infra/
packages/
├── agent-ready
├── autopilot
├── compiler
├── contracts
├── engine
├── llm
├── repair
└── storage
scripts/
tools/
└── whackiest
```
<!-- whackiest:end structure -->

## Team khaos

| Role | Name |
|---|---|
| Lead | Chaithanya R |
| Member | Sinchana Jeppu |
| Member | Rohan N Karadigudd |
| Member | Subhash Kashyap K H |

<!-- whackiest:meta profile=27950898a765 generator=v1 · sections between whackiest:begin/end markers are regenerated; edit outside them, or delete a section's markers to own it -->
