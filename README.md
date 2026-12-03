# MCPify

**Turn any legacy website into safe, verified MCP tools that AI agents, voice assistants and chat bots can use.**
*Build your site for humans; MCPify makes it agent-ready.*

> Team **khaos** · wHACKiest 2026 · Track 2: *Beyond the Browser* · finalist
> Live on AWS: **[app.mcpifyscsr.xyz](https://app.mcpifyscsr.xyz)** · Telegram bot: **[t.me/mcpify_sahayak_bot](https://t.me/mcpify_sahayak_bot)**

<p align="center">
  <img src="docs/screenshots/telegram-1-start-and-details.jpg" width="19%" alt="Telegram: start and details" />
  <img src="docs/screenshots/telegram-2-confirm-and-first-seal.jpg" width="19%" alt="Telegram: confirm and first seal" />
  <img src="docs/screenshots/telegram-3-otp-captcha-final-seal.jpg" width="19%" alt="Telegram: OTP, CAPTCHA, final seal" />
  <img src="docs/screenshots/telegram-4-seal-submitted.jpg" width="19%" alt="Seal page: submitted" />
  <img src="docs/screenshots/telegram-5-signed-receipt.jpg" width="19%" alt="Signed receipt" />
</p>
<p align="center"><em>A real run on the deployed system: a scholarship application filled from Telegram. The person approves with the Human Seal, types the OTP and the CAPTCHA, and gets an Application ID and a signed receipt.</em></p>

---

## Contents
1. [What MCPify does](#what-mcpify-does)
2. [Try it now: live URLs](#try-it-now-live-urls)
3. [MCPify Hub: the community layer](#mcpify-hub-the-community-layer)
4. [The four ways to use it](#the-four-ways-to-use-it) (Telegram · Voice · Claude / any MCP agent · Chrome extension)
5. [Complete demo script with prompts](#complete-demo-script-with-prompts)
6. [Screens](#screens)
7. [How it works](#how-it-works)
8. [Safety and privacy](#safety-and-privacy)
9. [Numbers: benchmarks and tokens saved](#numbers-benchmarks-and-tokens-saved)
10. [Tech stack](#tech-stack)
11. [Run it on your laptop](#run-it-on-your-laptop)
12. [Deploy your own (AWS)](#deploy-your-own-aws)
13. [Project reference](#project-reference) and [Team](#team-khaos)

<!-- whackiest:begin glance -->
## At a glance

| | |
|---|---|
| **Category** | Web application · Developer tool · AI / ML |
| **Languages** | TypeScript (92%), JavaScript (5%) |
| **Key technologies** | TypeScript, Vitest, WebAuthn (passkeys), Drizzle ORM, Fastify, Playwright, PostgreSQL, Zod |
| **Runtime** | Node.js 22 |
| **Components** | 16 workspace packages |
| **Tests** | 73 test files (Vitest, Playwright) |
| **Problem statement** | `PRODUCT.md` |
<!-- whackiest:end glance -->

<a id="problem"></a>
## What MCPify does

Most of the web was built only for humans. Government portals, university systems and small online stores usually have **no API**, so AI agents can only use them by taking a screenshot of every page and guessing where to click. That is slow, expensive and unsafe on forms that submit applications or payments.

MCPify fixes that once per task:

1. **Record:** someone does the task once in a real browser (the recorder).
2. **Compile:** MCPify turns the recording into a **verified tool**: typed inputs, steps with several ways to find each field, a check before and after every step, and a risk level per step (`read`, `fill`, `commit`, `auth`).
3. **Publish:** the tool is served over **MCP** (for any agent), **WebMCP** (one `<script>` tag on the site) and a **Chrome extension** (for sites that have not joined yet).
4. **Run:** an agent calls the tool. The engine fills the form as code, with **0 model calls**, verifies every step, and **pauses for the human** at OTP, CAPTCHA and every submit (**Human Seal**). Each finished run gets an **Ed25519-signed receipt**.
5. **Self-repair:** when the website changes, only the broken step is repaired and verified, or the run stops safely and asks a human.

Who it helps: **citizens** (fill government forms from Telegram or by voice, in their language), **website owners** (become agent-ready without rebuilding), **agent builders** (call real websites reliably).

## Try it now: live URLs

Everything runs on **one AWS EC2 instance (m7i.large, Sydney / ap-southeast-2)** with Docker Compose and Caddy (automatic HTTPS for every subdomain of `mcpifyscsr.xyz`). **All portals are fictional demo sites with test data**; nothing is a real government service.

### Main apps

| What | Link |
|---|---|
| **Telegram bot** (MCPify Sahayak) | https://t.me/mcpify_sahayak_bot |
| **Owner dashboard** | https://app.mcpifyscsr.xyz |
| **MCPify Hub** (community, GitHub sign-in) | https://hub.mcpifyscsr.xyz |
| **MCP endpoint** (Claude, n8n, ElevenLabs) | `https://mcp.mcpifyscsr.xyz/mcp` |
| **Live run view** (+ tokens & cost saved counter) | https://mcp.mcpifyscsr.xyz |
| **Voice page** (Sahayak) | https://voice.mcpifyscsr.xyz |
| **API health** | https://api.mcpifyscsr.xyz/health |

### Dashboard pages

| Page | Link |
|---|---|
| Observability (Brownie Challenge 3) | https://app.mcpifyscsr.xyz/observability |
| Sites | https://app.mcpifyscsr.xyz/sites |
| Tools | https://app.mcpifyscsr.xyz/tools |
| Runs | https://app.mcpifyscsr.xyz/runs |
| Receipts | https://app.mcpifyscsr.xyz/receipts |
| Repairs | https://app.mcpifyscsr.xyz/repairs |
| Audit log | https://app.mcpifyscsr.xyz/audit |
| Autopilot | https://app.mcpifyscsr.xyz/autopilot |
| Weather (portal health) | https://app.mcpifyscsr.xyz/weather |
| Record a tool | https://app.mcpifyscsr.xyz/record |
| Injection Arena (needs `LAB_TOKEN`) | https://app.mcpifyscsr.xyz/arena |
| Human Seal setup | https://app.mcpifyscsr.xyz/seal/setup |

### Hub pages

| Page | Link |
|---|---|
| Hub home (community tools) | https://hub.mcpifyscsr.xyz |
| Sign in | https://hub.mcpifyscsr.xyz/hub/login |
| My profile (credits, MCP key) | https://hub.mcpifyscsr.xyz/hub/me |
| Q&A + AI explainer videos | https://hub.mcpifyscsr.xyz/hub/questions |
| Requests | https://hub.mcpifyscsr.xyz/hub/requests |
| Leaderboard | https://hub.mcpifyscsr.xyz/hub/leaderboard |
| All sites' tools | https://hub.mcpifyscsr.xyz/hub/sites |
| Publish a tool | https://hub.mcpifyscsr.xyz/hub/publish |
| Guide ("Make a tool") | https://hub.mcpifyscsr.xyz/hub/guide |

### Demo portals (fictional, test data only)

| Portal | Site | Demo OTPs |
|---|---|---|
| State Scholarship | https://scholarship.mcpifyscsr.xyz | https://scholarship.mcpifyscsr.xyz/phone |
| University Fees | https://fees.mcpifyscsr.xyz | https://fees.mcpifyscsr.xyz/phone |
| Student Bus Pass (Sahayak voice button) | https://buspass.mcpifyscsr.xyz | https://buspass.mcpifyscsr.xyz/phone |
| Demo Bazaar (shop) | https://shop.mcpifyscsr.xyz | https://shop.mcpifyscsr.xyz/phone |
| Layout Lab (change the layout live, M1–M12; needs the lab token) | https://scholarship.mcpifyscsr.xyz/__lab | |

### Code and deployment

| What | Link |
|---|---|
| GitHub repo | https://github.com/RohanNK86/Khaos |
| CI and deploy runs | https://github.com/RohanNK86/Khaos/actions |
| Deploy workflow (manual "Run workflow") | https://github.com/RohanNK86/Khaos/actions/workflows/deploy.yml |
| Repo secrets and variables | https://github.com/RohanNK86/Khaos/settings/variables/actions |
| GitHub OAuth apps (Hub sign-in) | https://github.com/settings/developers |
| AWS EC2 instance (Sydney, m7i.large) | https://ap-southeast-2.console.aws.amazon.com/ec2/home?region=ap-southeast-2#InstanceDetails:instanceId=i-01f4db6313df1d669 |
| AWS Systems Manager (Fleet Manager) | https://ap-southeast-2.console.aws.amazon.com/systems-manager/fleet-manager?region=ap-southeast-2 |
| AWS billing and credits | https://console.aws.amazon.com/billing/home#/credits |
| ElevenLabs integrations | https://elevenlabs.io/app/agents/integrations |
| Domain DNS (gen.xyz) | https://gen.xyz → My Account → My Domains → mcpifyscsr.xyz |

The admin links need the matching logins (GitHub repo admin, AWS account, ElevenLabs, gen.xyz); nothing here is a secret.

### Server access

```powershell
ssh -i "$env:USERPROFILE\.ssh\mcpify.pem" ubuntu@16.176.117.1
cd ~/Khaos && ./infra/deploy.sh status
```
(macOS / Linux: `ssh -i ~/.ssh/mcpify.pem ubuntu@16.176.117.1`. Or AWS console → EC2 → Connect → Session Manager, then `sudo -iu ubuntu`.) The old `*.16-176-117-1.sslip.io` links no longer work; use only the `mcpifyscsr.xyz` ones.

> The deployment was built for the hackathon and may be switched off later.

### Demo data (all fictional)

| Use | Values |
|---|---|
| Scholarship applicant | Asha Demo · DOB 2005-04-12 · Female · mobile 9876543210 · asha.demo@example.com · B.Sc · 2nd Year · Demo Government College · income 180000 · OBC · declaration: yes |
| Scholarship status | an Application ID from a finished run (e.g. `SSP-2026-000124`) + the applicant's date of birth |
| Fees | student ID `DEMO2026001` · portal password `demo@123` (you type it; MCPify never stores it) · name on card: any |
| Bus pass | pass number `BPS-2025-004217` · DOB 2004-08-19 · new period 2026-12-01 to 2027-05-31 · photo: the built-in sample |
| Demo Bazaar | order `DB-ORD-100245` · mobile 9876543210 · item "Steel water bottle, 1 litre" · reason "Damaged item" |
| OTPs | open the demo phone page; each OTP is shown there |

## MCPify Hub: the community layer

**Why we built it.** One team can record tools for a few websites. India alone has thousands of portals (every state, university, transport corporation and municipality has its own), and they change all the time. MCPify only scales if **the people who use those websites can share the tools**, keep them working, and help each other. The Hub is where that happens: **one recording, by anyone, helps everyone** who needs the same form.

| | What it does | Why it matters |
|---|---|---|
| **Publish** | Anyone records a task and publishes it as a community tool | the long tail of websites gets covered by the people who use them |
| **Health checks** | Every published tool gets a real dry run on the website; the result is shown on the tool | you can see if a tool works *today* before you trust it |
| **Verified** | A Hub maintainer verifies tools that pass; **unverified tools can only run as dry runs** (enforced by the API) | nobody can send a form with an untested tool |
| **Install → My MCP** | Star and install tools into **your personal MCP endpoint** (`https://mcp.mcpifyscsr.xyz/u/<your-key>/mcp`) | your agent gets exactly the tools you chose |
| **Fixes** | When a site changes, anyone proposes a fix; the author or a maintainer accepts it as a new version | broken tools get repaired by the community, not abandoned |
| **Request board** | Ask for a tool for a website; whoever builds it earns the credits | builders work on what people actually need |
| **Credits + leaderboard** | Credits for tools that pass health checks, stars, accepted fixes and answers | rewards real usefulness, not uploads |
| **Q&A** | Ask how to do something; others answer; "I need this too" votes | non-technical people get help next to the tools |
| **AI explainer videos** | The **most-voted question (3+ votes)** becomes a short captioned video, made from the community's answers and the tool's real steps | people who don't read long answers can watch 60 seconds |
| **For website owners** | "Add to my website" turns a community tool into an official one on the owner's site (dashboard → Sites) | owners adopt what the community already built |

**How the AI explainer video is made** ([apps/api/src/hub/explainer.ts](apps/api/src/hub/explainer.ts)): a Hub maintainer clicks *Generate* on the up-next question → Claude Haiku writes a 3–7 scene script **using only the question, the top answers and the tool's steps** (personal details removed; a built-in template is used when no AI key is set) → the scenes are played in headless Chromium and recorded with Playwright into a `.webm` (about 90 s, one Haiku call ≈ $0.001) → the video appears on the question, with captions and an optional read-aloud voice.

| The top-voted question ("4 need this") with its AI explainer playing | Q&A: the most-wanted question gets the video |
|---|---|
| ![](docs/screenshots/hub-question-explainer-video.jpg) | ![](docs/screenshots/hub-questions.jpg) |
| **Community tools with health checks** | **A tool: steps, health check, verified badge** |
| ![](docs/screenshots/hub-home.jpg) | ![](docs/screenshots/hub-tool.jpg) |
| **Leaderboard** | **Make a tool guide** |
| ![](docs/screenshots/hub-leaderboard.jpg) | ![](docs/screenshots/hub-guide.jpg) |

## The four ways to use it

All four are clients of **the same MCP server and the same verified tools**. Safety does not depend on which one you use: OTP, CAPTCHA and the final submit always come back to the person.

### 1. Telegram bot (n8n + Claude Haiku + MCPify)

Open **[t.me/mcpify_sahayak_bot](https://t.me/mcpify_sahayak_bot)** and press **Start**.

**Prompts to try**

```text
Hi! I want to apply for the State Post-Matric Scholarship.
Name: Asha Demo
Date of birth: 2005-04-12
Gender: Female
Mobile: 9876543210
Email: asha.demo@example.com
Course: B.Sc
Year of study: 2nd Year
Institution: Demo Government College
Annual family income: 180000
Category: OBC
Declaration: I confirm the details are true.
Please fill the application.
```

Then: **"Yes"** → open the **seal link**, approve with the seal password → reply **"Done"** → type the **OTP** from https://scholarship.mcpifyscsr.xyz/phone → type the **CAPTCHA** letters from the picture the bot sends → approve the **second seal** (final submit) → **"Done"**. The bot replies with the **Application ID** and the receipt.

Shorter ones:
- `Track my order DB-ORD-100245, mobile 9876543210`
- `Check my fee dues, student ID DEMO2026001` (it asks for the portal password; give `demo@123`)
- `Renew my bus pass BPS-2025-004217, born 19 Aug 2004, from 1 Dec 2026 to 31 May 2027, just check it (dry run)`
- `Check the status of application SSP-2026-000124, date of birth 2005-04-12`

| 1. Details | 2. Confirm + first seal | 3. OTP, CAPTCHA, final seal | 4. Sealed and submitted | 5. Signed receipt |
|---|---|---|---|---|
| ![](docs/screenshots/telegram-1-start-and-details.jpg) | ![](docs/screenshots/telegram-2-confirm-and-first-seal.jpg) | ![](docs/screenshots/telegram-3-otp-captcha-final-seal.jpg) | ![](docs/screenshots/telegram-4-seal-submitted.jpg) | ![](docs/screenshots/telegram-5-signed-receipt.jpg) |

#### The n8n workflow behind the bot

Telegram is just one more MCP client. The bot is a 4-step **n8n** workflow ("MCPify Sahayak (Telegram)", published):

![The n8n workflow: Telegram Trigger, Accept text messages, AI Agent (Claude Haiku, Memory, MCPify MCP tool), Deliver reply](docs/screenshots/n8n-workflow.png)

```mermaid
flowchart LR
  T[Telegram Trigger<br/>updates: message] --> F[Accept text messages<br/>If: message.text exists]
  F --> A[AI Agent]
  A --> D[Deliver reply<br/>Code: split text + IMAGE line<br/>→ Send Photo if CAPTCHA<br/>→ Send Message]
  M1[(Claude Haiku<br/>claude-haiku-5-5)] -. chat model .-> A
  M2[(Memory<br/>per chat.id, 30 msgs)] -. memory .-> A
  M3[(MCPify<br/>MCP Client Tool<br/>https://mcp.mcpifyscsr.xyz/mcp)] -. tools .-> A
```

| Node | Settings |
|---|---|
| Telegram Trigger | credential = the BotFather token; Updates: `message` |
| Accept text messages | If `{{ $json.message.text }}` exists (ignores stickers, voice notes) |
| AI Agent | prompt = `{{ $json.message.text }}`; system message = the one in [docs/TELEGRAM.md §5](docs/TELEGRAM.md) |
| Claude Haiku | Anthropic Chat Model, `claude-haiku-5-5`, temperature 0.2 |
| Memory | Simple Memory, session key = chat id, window 30 |
| MCPify | MCP Client Tool, endpoint `https://mcp.mcpifyscsr.xyz/mcp`, HTTP Streamable, no auth, all tools |
| Deliver reply | Code node splits the reply; a line `IMAGE: <url>` becomes a Telegram photo (the CAPTCHA), the rest a text message |

Build it yourself in about 15 minutes with [docs/TELEGRAM.md](docs/TELEGRAM.md) (bot from @BotFather, the 7-node version, system message, troubleshooting).

### 2. Voice: "MCPify Sahayak" (ElevenLabs agent + MCPify)

Open https://buspass.mcpifyscsr.xyz (or https://voice.mcpifyscsr.xyz) and press **Start a call** (bottom-right). Allow the microphone.

**Say:**
- *"I want to renew my bus pass. The pass number is B P S 2025 004217, date of birth 19 August 2004, for 1 December 2026 to 31 May 2027. Just check it, don't submit."* (dry run; the forgiving inputs accept spoken dates and numbers)
- *"Track my order D B ORD 100245, mobile 98765 43210."*
- *"Check the status of application S S P 2026 000124, date of birth 12 April 2005."*

The agent (`claude-haiku-5-5` on ElevenLabs) calls the same MCP tools, reads back the details, and asks **"Shall I submit?"** before anything is sent. English works end to end; Kannada and Hindi prompts are shown on the voice page but were not tested end to end.

| Sahayak button on the Bus Pass portal | Voice page (agent + portal + live run) | The agent on ElevenLabs |
|---|---|---|
| ![](docs/screenshots/portal-buspass-sahayak.jpg) | ![](docs/screenshots/voice-page.jpg) | ![](docs/screenshots/voice-elevenlabs-agent.jpg) |

Set up your own agent: `ELEVENLABS_API_KEY` in `.env`, then `pnpm voice:up --url https://mcp.<your-domain>/mcp` (creates or updates the agent, its prompt and model; it does not start a call).

### 3. Claude (or any MCP agent)

```bash
claude mcp add --transport http mcpify https://mcp.mcpifyscsr.xyz/mcp
```
Claude Desktop / Cursor / any MCP client: add a remote server with URL `https://mcp.mcpifyscsr.xyz/mcp` (streamable HTTP). Then keep **https://mcp.mcpifyscsr.xyz** open to watch every step live.

**Prompts:**
- *"Use mcpify to apply for the state scholarship for Asha Demo: born 2005-04-12, female, mobile 9876543210, asha.demo@example.com, B.Sc 2nd Year, Demo Government College, income 180000, OBC, she confirms the declaration."*
- *"Do a dry run of renewing bus pass BPS-2025-004217 (DOB 2004-08-19) from 2026-12-01 to 2027-05-31."*
- *"Track Demo Bazaar order DB-ORD-100245 with mobile 9876543210, then start a return of the steel water bottle because it was damaged. Dry run only."*
- *"What forms am I eligible for? I just passed Class 12."* (Autopilot: `mcpify_radar`, `mcpify_life_event`)
- *"Verify receipt bcae4a0f-2ba9-4523-a3d1-3b41a6aa3637."* (`mcpify_verify_receipt`)

**Tools on the server:** 7 portal tools (`scholarship__apply_scholarship`, `scholarship__check_application_status`, `fees__check_dues`, `fees__pay_semester_fee`, `buspass__renew_bus_pass`, `shop__track_order`, `shop__return_item`) and 7 helpers (`mcpify_continue`, `mcpify_get_run`, `mcpify_cancel`, `mcpify_verify_receipt`, `mcpify_radar`, `mcpify_life_event`, `mcpify_cascade_status`). Every portal tool accepts `mcpify_dry_run: true`. Personal endpoint with installed Hub tools: `https://mcp.mcpifyscsr.xyz/u/<your-key>/mcp` (shown on Hub → My MCP).

**Claude in VS Code** applying for the scholarship through the MCPify tools (this run was on a laptop copy of the stack, so its two links are blurred; the deployed MCP endpoint behaves the same). Claude fills all three pages, then stops and hands the OTP send to the person through the seal page:

![Claude Code in VS Code calling scholarship__apply_scholarship and pausing for the Human Seal](docs/screenshots/claude-vscode-apply.png)

| Live run view: every step checked, and the savings counter | The same run in the dashboard |
|---|---|
| ![](docs/screenshots/live-view.jpg) | ![](docs/screenshots/dashboard-run-telegram.jpg) |

### 4. Chrome extension (user mode, for sites that have not joined)

```bash
MCPIFY_DEMO_ORIGINS=https://scholarship.mcpifyscsr.xyz,https://fees.mcpifyscsr.xyz,https://buspass.mcpifyscsr.xyz,https://shop.mcpifyscsr.xyz \
MCPIFY_API_BASE=https://api.mcpifyscsr.xyz pnpm --filter @mcpify/extension build
```
Chrome → `chrome://extensions` → Developer mode → **Load unpacked** → `apps/extension/dist`. Open a portal and click the MCPify icon to open the side panel. (A plain `pnpm build:web` builds it for a laptop copy of the stack.)

What to show: **Tools** for the open site (with step counts and "sends: asks you first"), **Dry run** and **Network guard** switches, **Ask about this site** (*"What documents do I need?"*), the site **FAQ**, **Radar** (*"What you may be owed"* from details saved on the device), **Chat** (*"check the status of SSP-2026-000124"*), and **Settings** → saved details in a PIN-locked vault on the device (never sent to our server).

| Portal + side panel | Radar | Chat |
|---|---|---|
| ![](docs/screenshots/extension-on-portal.jpg) | ![](docs/screenshots/extension-sidepanel-radar.jpg) | ![](docs/screenshots/extension-sidepanel-chat.jpg) |

**Site owners** can skip the extension: one script tag publishes the tools in the page through WebMCP (`navigator.modelContext`). Copy it from Dashboard → Sites → a site → *Copy script tag*.

## Complete demo script with prompts

A 10-minute run of the whole product. Before you start: `./infra/deploy.sh reset` on the server (tools back to v1 so the repair moment happens), seal password set on https://app.mcpifyscsr.xyz/seal/setup, the n8n workflow published, extension built for the deployed portals.

| Time | Screen | Do / say |
|---|---|---|
| 0:00 | slides | **Problem:** sites without APIs; screenshot agents are slow, costly and unsafe on forms. **Idea:** "AI fills, the human seals". |
| 1:00 | Dashboard → **Record** (or a 25 s clip) | Record a task once → compile → the step contracts in **Tools → Apply for State Scholarship** (20 steps, risk badges, locators, pre/post checks) → Approve. |
| 2:00 | **Phone: Telegram** + laptop: **live view** | Paste the Asha Demo message (above) → "Yes" → **seal link**, approve with the password → "Done" → OTP from `/phone` → CAPTCHA picture → final seal → **Application ID + receipt**. The live view shows every step checked and the **counter** going up. |
| 4:30 | Bus Pass portal → **Start a call** | Say the bus pass dry-run line. Point out: spoken dates and numbers are understood (forgiving inputs), nothing is sent in a dry run. |
| 5:30 | **Layout Lab** + Claude | Tick **M1 + M2** in https://scholarship.mcpifyscsr.xyz/__lab → ask Claude for a scholarship **dry run** → the broken step is **repaired inside the run** (tool becomes v2, see **Repairs**). Optional: **M8** (new required field) → it **stops safely**. |
| 7:00 | Dashboard → **Arena** | Injection Arena (M11/M12): hidden instructions and a decoy button; MCPify warns and never obeys. |
| 7:30 | Chrome **extension** | Side panel on a portal: tools, dry run + network guard, *Ask about this site*, Radar. |
| 8:00 | **Hub** | Community tools with health checks and "verified", **Q&A** with the **AI explainer video**, **My MCP** personal endpoint, leaderboard. |
| 8:45 | Dashboard → **Receipts**, **Weather**, **Observability** | Verify a receipt signature; watchdog tiles (green/amber/red); live traffic. |
| 9:15 | live view counter | Tokens and cost saved vs screenshot agents (estimate, see below); benchmarks 100/100, ~0.7 s, 0 model calls. |
| 9:40 | slides | Privacy in one breath (next section), who pays, close. |

Fallbacks: if a live part stalls for more than 10 s, play the recorded clip; everything also runs on a laptop (`pnpm demo`).

## Screens

<details open><summary><b>Owner dashboard</b> (app.mcpifyscsr.xyz)</summary>

| Home | Tools | Step contracts of one tool |
|---|---|---|
| ![](docs/screenshots/dashboard-home.jpg) | ![](docs/screenshots/dashboard-tools.jpg) | ![](docs/screenshots/dashboard-tool-steps.jpg) |
| **Runs** | **Signed receipt** | **Repairs** (verified fix proposals) |
| ![](docs/screenshots/dashboard-runs.jpg) | ![](docs/screenshots/dashboard-receipt.jpg) | ![](docs/screenshots/dashboard-repairs.jpg) |
| **Autopilot** (Radar, life events) | **Portal weather** (watchdog) | **Injection arena** |
| ![](docs/screenshots/dashboard-autopilot.jpg) | ![](docs/screenshots/dashboard-weather.jpg) | ![](docs/screenshots/dashboard-arena.jpg) |
| **Sites** | **Per-site catalog + script tag** | **Observability** |
| ![](docs/screenshots/dashboard-sites.jpg) | ![](docs/screenshots/dashboard-site-catalog.jpg) | ![](docs/screenshots/dashboard-observability.jpg) |
| **Record a task** | **Audit log** | **Receipts** |
| ![](docs/screenshots/dashboard-record.jpg) | ![](docs/screenshots/dashboard-audit.jpg) | ![](docs/screenshots/dashboard-receipts.jpg) |
</details>

<details open><summary><b>Human Seal</b></summary>

| Set up (passkey or password) | After the final approval |
|---|---|
| ![](docs/screenshots/seal-setup.jpg) | ![](docs/screenshots/seal-submitted.jpg) |
</details>

<details open><summary><b>MCPify Hub</b> (hub.mcpifyscsr.xyz)</summary>

| Community tools | A tool (steps, health check, verified) | Make a tool guide |
|---|---|---|
| ![](docs/screenshots/hub-home.jpg) | ![](docs/screenshots/hub-tool.jpg) | ![](docs/screenshots/hub-guide.jpg) |
| **Q&A** | **AI explainer video on a question** | **Websites** |
| ![](docs/screenshots/hub-questions.jpg) | ![](docs/screenshots/hub-question.jpg) | ![](docs/screenshots/hub-sites.jpg) |
| **Request board** | **Leaderboard** | **Publish a tool** |
| ![](docs/screenshots/hub-requests.jpg) | ![](docs/screenshots/hub-leaderboard.jpg) | ![](docs/screenshots/hub-publish.jpg) |
| **Sign in (GitHub)** | **AI explainer playing** | |
| ![](docs/screenshots/hub-login.jpg) | ![](docs/screenshots/hub-question-explainer-video.jpg) | |
</details>

<details open><summary><b>Demo portals</b> (fictional)</summary>

| State Scholarship | Application status | Demo phone (OTPs) |
|---|---|---|
| ![](docs/screenshots/portal-scholarship.jpg) | ![](docs/screenshots/portal-scholarship-status.jpg) | ![](docs/screenshots/portal-phone-otp.jpg) |
| **University Fees** | **Demo Bazaar** | **Track order** |
| ![](docs/screenshots/portal-fees.jpg) | ![](docs/screenshots/portal-shop.jpg) | ![](docs/screenshots/portal-shop-track.jpg) |
| **Layout Lab** (M1–M12) | **Bus Pass + Sahayak** | **Live run view** |
| ![](docs/screenshots/portal-layout-lab.jpg) | ![](docs/screenshots/portal-buspass-sahayak.jpg) | ![](docs/screenshots/live-view.jpg) |
</details>

## How it works

```mermaid
flowchart LR
  subgraph L1["01 · Learn + compile (once per task)"]
    A[Demonstration] --> B[Playwright recorder] --> C[Compiler<br/>rules + Claude Haiku 5.5] --> D[Semantic Step Contracts] --> E[Versioned registry<br/>Postgres]
  end
  subgraph L2["02 · Verified execution (every agent call)"]
    F[Claude · Telegram · Voice · Extension] --> G[MCP / WebMCP tool call] --> I[Check → Execute → Verify<br/>0 model calls] --> H[Pause: seal · OTP · CAPTCHA] --> J[Submit · signed receipt]
  end
  subgraph L3["03 · Verified selective repair (only on failure)"]
    K[Freeze failed step] --> M[Collect evidence] --> N[Propose fix] --> O[Replay in the run] --> P{Verified and<br/>reversible?}
    P -- yes --> Q[Tool v+1]
    P -- no --> R[Stop safely, human review]
  end
  E -- load contract --> I
  I -- step check fails --> K
  Q --> E
```

### Semantic Step Contracts

Each step is a contract, not a recorded click (a real step from the Demo Bazaar *Track order* tool):

```json
{
  "id": "enter_order_id",
  "intent": "Fill the order ID",
  "action": {
    "type": "fill",
    "param": "order_id"
  },
  "locators": [
    {
      "kind": "testid",
      "value": "order_id"
    },
    {
      "kind": "id",
      "value": "txtOrderId"
    },
    {
      "kind": "name",
      "value": "orderId"
    },
    {
      "kind": "label",
      "value": "Order ID"
    }
  ],
  "pre": [
    {
      "kind": "visible",
      "locators": [
        {
          "kind": "testid",
          "value": "order_id"
        },
        {
          "kind": "id",
          "value": "txtOrderId"
        },
        {
          "kind": "name",
          "value": "orderId"
        },
        {
          "kind": "label",
          "value": "Order ID"
        }
      ]
    }
  ],
  "post": [
    {
      "kind": "valueEquals",
      "locators": [
        {
          "kind": "testid",
          "value": "order_id"
        },
        {
          "kind": "id",
          "value": "txtOrderId"
        },
        {
          "kind": "name",
          "value": "orderId"
        },
        {
          "kind": "label",
          "value": "Order ID"
        }
      ],
      "param": "order_id"
    },
    {
      "kind": "noErrorNear",
      "locators": [
        {
          "kind": "testid",
          "value": "order_id"
        },
        {
          "kind": "id",
          "value": "txtOrderId"
        },
        {
          "kind": "name",
          "value": "orderId"
        },
        {
          "kind": "label",
          "value": "Order ID"
        }
      ]
    }
  ],
  "risk": "fill",
  "repair": "auto"
}
```

| Risk | Rule |
|---|---|
| `read` | runs freely |
| `fill` | runs; automatic repair allowed |
| `commit` (Next / Save / Submit) | the person reviews and approves (**Human Seal**: passkey or password, bound to a digest of exactly what will be sent) |
| `auth` (login, OTP, CAPTCHA, payment) | the person does it; **never** automated, **never** auto-repaired |

**Dry run** fills and checks but skips every send; on third-party sites a network guard also blocks every POST/PUT/PATCH/DELETE. We used it once on a real site (India Post "Calculate Postage": 4 steps verified, the POST blocked, nothing sent).

**Self-repair**, measured on the Layout Lab (bench/results/summary.md): 7 of 10 layout changes pass unchanged, **M1+M2** and **M9** are healed inside the run (tool v+1), **M6** and **M8** stop safely for a human. **M11/M12** (prompt injection in the page) are reported as warnings and never change what the engine does.

**Also built:** Autopilot (Radar of schemes you may be owed, life-event cascades that start several forms, conflict checks), watchdog canary dry runs every 5 minutes (portal weather), receipt chain (tamper detection), MCPify Hub (publish, health checks, verify, stars, installs into a personal MCP, fixes, request board, credits, Q&A, AI explainer videos), similar-form suggestions, forgiving inputs for voice, mcpify.js (WebMCP script tag).

## Safety and privacy

- **The AI never sees secrets.** Passwords and OTPs are typed by the person and passed straight to the page; they are never stored in logs, the database, traces or receipts. Fields marked `sensitive` are redacted before any LLM call.
- **No model at run time.** Filling forms is verified code (0 model calls); the LLM is used only to compile tools, help repair, answer "ask about this site", and write Hub explainer scripts, capped per day (`LLM_DAILY_CALL_LIMIT`).
- **The human seals every submit,** with a passkey or seal password, on a page that shows exactly what will be sent.
- **CAPTCHA is never solved by AI.** The picture is shown to the person.
- **On-device vault.** The extension's saved details are encrypted with a PIN and stay on the device.
- **Real third-party sites: dry run only**, at human pace, a few runs at most.
- **Signed proof.** Every finished run gets an Ed25519 receipt chained to the previous one.
- **Prompt injection:** text on a page can never change the tool's steps; suspicious text is reported.
- **Hosting:** the demo server is AWS **Sydney** (ap-southeast-2) using the Claude API. A real deployment for India would run in AWS Mumbai with Claude on Amazon Bedrock in India.

**Known gaps** (honest list): the owner dashboard and owner API have **no login yet**; the Human Seal uses one shared demo identity; non-sensitive inputs (name, mobile, email) are stored in run records with no retention policy yet; Kannada/Hindi voice is untested end to end; the measured computer-use baseline was not run.

## Numbers: benchmarks and tokens saved

**Measured** (bench/results/summary.md: Apple M3, headless Chromium, no LLM configured):

| Flow | Runs | Success | Mean time | Model calls |
|---|---|---|---|---|
| Scholarship apply (20 steps) | 20 | 20/20 | 712 ms | 0 |
| Application status (5 steps) | 20 | 20/20 | 234 ms | 0 |
| Fee dues (7 steps) | 20 | 20/20 | 264 ms | 0 |
| Fee payment, dry run (9 steps) | 20 | 20/20 | 418 ms | 0 |
| Bus pass renewal (15 steps) | 20 | 20/20 | 777 ms | 0 |

**Tokens and cost saved: an estimate, not a measurement.** The live view counts it per MCP call ([apps/mcp-server/src/savings.ts](apps/mcp-server/src/savings.ts)). It compares MCPify with a **screenshot agent on Claude Sonnet 5.5** ($2 / $10 per million input / output tokens) filling the same form:

- the screenshot agent takes one turn per form step plus 2 (open the page, read the result); each turn sends ~2,000 fixed prompt tokens, the last 3 screenshots (1280×800 ≈ 1,365 tokens each) and ~200 tokens of history per earlier turn, and writes ~150 tokens;
- MCPify, priced on the same model, costs the calling agent ~600 tokens per MCP call (arguments + compact result); the engine makes 0 model calls (measured above).

| Form | Screenshot agent | MCPify | Saved |
|---|---|---|---|
| Scholarship apply (20 steps, 5 calls) | ≈179,495 tokens · $0.385 | 3,000 tokens · $0.010 | **≈176,495 tokens · $0.375 (~98%)** |
| Bus pass renewal (15 steps, 4 calls) | ≈129,270 · $0.279 | 2,400 · $0.008 | ≈126,870 · $0.271 |
| Fee dues (7 steps, 2 calls) | ≈59,310 · $0.129 | 1,200 · $0.004 | ≈58,110 · $0.125 |
| Status check (5 steps, 1 call) | ≈43,820 · $0.096 | 600 · $0.002 | ≈43,220 · $0.094 |

Only runs started through MCP count (not watchdog checks); the counter resets when the server restarts. The real computer-use baseline is in `bench/README.md` and needs a paid API run.

## Tech stack

| Layer | What we used |
|---|---|
| Language / build | TypeScript (strict, ESM), Node 22, pnpm workspaces (16 packages), Zod contracts, Vitest |
| Automation | Playwright (recorder, engine driver, explainer videos), a DOM driver for the extension, declarativeNetRequest network guard |
| API + data | Fastify, Drizzle ORM, PostgreSQL, Ed25519 receipts (local key; KMS-ready), local blob store (S3-ready) |
| Agent interfaces | MCP server (official TypeScript SDK, streamable HTTP), WebMCP / MCP-B (`mcpify.js`), Chrome MV3 extension |
| AI | Claude Haiku 5.5 (`claude-haiku-5-5`) through `packages/llm` (Claude API or Amazon Bedrock) |
| Clients | ElevenLabs Agents (voice), n8n + Telegram Bot API, WhatsApp (docs/WHATSAPP.md) |
| Web | Next.js dashboard + Hub, WebAuthn passkeys (Human Seal), GitHub OAuth (Hub sign-in) |
| Infra | AWS EC2 (one **m7i.large**, Sydney ap-southeast-2), Docker Compose, Caddy (automatic HTTPS, wildcard domain), GitHub Actions CI → CD via OIDC + SSM Run Command |

## Run it on your laptop

Needs Node 22+, pnpm (via corepack), Docker.

```bash
git clone https://github.com/RohanNK86/Khaos.git mcpify && cd mcpify
corepack enable && pnpm install
pnpm --filter @mcpify/portals exec playwright install chromium
cp .env.example .env            # optional: ANTHROPIC_API_KEY for the AI parts (everything else works without it)
docker compose up -d            # Postgres
pnpm demo                       # API :4000, portals :5101-5104, MCP server :4100 (+ builds mcpify.js and the extension)
pnpm --filter @mcpify/dashboard dev   # dashboard + Hub on :3000
```

`pnpm demo` starts the API (port 4000), the MCP server and live run view (port 4100), and the four portals (ports 5101–5104); the dashboard and Hub run on port 3000. Claude Code inside this repo finds the local MCP server through `.mcp.json`. On every portal, `/phone` shows the demo OTPs and `/__lab` changes the layout.

- Reset before a rehearsal: `pnpm demo:reset` (tools back to v1, portals cleared).
- Fill the Hub with demo community data: `pnpm --filter @mcpify/api hub:demo`.
- Public URLs from a laptop (for Telegram or voice): `pnpm telegram` (Cloudflare quick tunnels; prints the MCP URL) or `pnpm voice:up`.
- Make a new tool: `pnpm --filter @mcpify/recorder record --site scholarship --task <name>` → `pnpm --filter @mcpify/compiler compile --recording <file>` → approve it in the dashboard (Tools) or `pnpm --filter @mcpify/mcp-server approve <draft.json>`.
- Benchmarks: `pnpm --filter @mcpify/bench bench`. Tests: `pnpm test` (Postgres running).

## Deploy your own (AWS)

Full guide: [infra/README.md](infra/README.md). In short: one EC2 instance (Ubuntu 24.04; ours is an **m7i.large**, a t3.large also works; 30 GB disk), an Elastic IP, a wildcard DNS record `*.<domain>` → the IP (or use `<ip-with-dashes>.sslip.io`), then on the box:

```bash
git clone https://github.com/RohanNK86/Khaos.git && cd Khaos
cp .env.aws.example .env && nano .env    # DOMAIN, POSTGRES_PASSWORD, LAB_TOKEN, optional ANTHROPIC_API_KEY, HUB_MAINTAINERS, GitHub OAuth
./infra/deploy.sh up                     # build + start (Caddy gets HTTPS certificates)
./infra/deploy.sh status                 # every URL should say 200
```
Day to day: `./infra/deploy.sh reset | hub-demo | repoint | logs | update | down`. CI/CD: `.github/workflows/deploy.yml` deploys every green `main` through OIDC + SSM (setup in infra/README.md). After a domain change: update `DOMAIN`, `up`, `reset`, `repoint`, then point n8n, `pnpm voice:up --url` and the extension build at the new domain.

## Project reference

The sections below are generated from the code by the wHACKiest README tool. Deeper docs: [How it works](docs/HOW-IT-WORKS.md) · [Contracts](docs/01-CONTRACTS.md) · [Architecture](docs/00-ARCHITECTURE.md) · [Demo](docs/DEMO.md) · [Telegram](docs/TELEGRAM.md) · [WhatsApp](docs/WHATSAPP.md) · [Status](docs/STATUS.md).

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
| **@mcpify/api** | `apps/api` | Fastify 5 + Drizzle (Postgres) API at `https://api.mcpifyscsr.xyz` (port 4000) (env `API_PORT`). Implements every endpoint of `docs/01-CONTRACTS.md` §11, runs tools server-side (Playwright), issues signed receipts, and proxies agent steps to Claude. |
| **@mcpify/dashboard** | `apps/dashboard` | — |
| **@mcpify/extension** | `apps/extension` | MCPify in the user's own tab (Chrome MV3) |
| **@mcpify/mcp-server** | `apps/mcp-server` | Remote MCP server (streamable HTTP, stateless) at `https://mcp.mcpifyscsr.xyz/mcp` (port 4100) (env `MCP_PORT`), plus a **live run view** at `https://mcp.mcpifyscsr.xyz` (same port). It is a thin client of the MCPify API (`API_URL`; on the server `http://api:4000`, see `apps/api`): the API owns tools, runs,… |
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

<!-- whackiest:begin configuration -->
## Configuration

Set these in `.env` (template: `.env.example`):

| Variable | Notes |
|---|---|
| `LLM_PROVIDER` | the code default is bedrock: keep this line |
| `ANTHROPIC_API_KEY` |  |
| `ELEVENLABS_API_KEY` | Voice (optional). `pnpm voice:up` fills ELEVENLABS_AGENT_ID and PUBLIC_MCP_URL in for you. |
| `ELEVENLABS_AGENT_ID` |  |
| `PUBLIC_MCP_URL` |  |
<!-- whackiest:end configuration -->

<!-- whackiest:begin testing -->
## Testing

73 test files using Vitest, Playwright.

```bash
pnpm test
```
<!-- whackiest:end testing -->

<!-- whackiest:begin models -->
## Models

**Providers / frameworks:** Claude API (Anthropic SDK), Amazon Bedrock

**Model identifiers referenced in code:** `claude-haiku-5-5`, `anthropic.claude-haiku-5-5`, `llamaindex`
<!-- whackiest:end models -->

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
| `pnpm tunnel` | Cloudflare quick tunnel to the local MCP server (port 4100) |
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

<!-- whackiest:begin integrations -->
## Integrations

- **Model Context Protocol**: exposes tools to any MCP client (Claude, IDEs, agents)
- **MCP client config**: `.mcp.json` registers the local server
- **WebMCP**: tools registered in-page via `navigator.modelContext`
- **Chrome extension**: Manifest V3 browser extension
- **WhatsApp**: bot / messaging entry point
- **ElevenLabs**: voice agent
- **Amazon Bedrock**: Claude via AWS
- **GitHub Actions**: `ci.yml`, `deploy.yml`, `readme.yml`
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
├── screenshots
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

## Features

- **api**: Fastify 5 + Drizzle (Postgres) API at `https://api.mcpifyscsr.xyz` (port 4000) (env `API_PORT`). Implements every endpoint of `docs/01-CONTRACTS.md` §11, runs tools server-side (Playwright), issues signed receipts, and proxies agent steps to Claude.
- **extension**: MCPify in the user's own tab (Chrome MV3)
- **mcp-server**: Remote MCP server (streamable HTTP, stateless) at `https://mcp.mcpifyscsr.xyz/mcp` (port 4100) (env `MCP_PORT`), plus a **live run view** at `https://mcp.mcpifyscsr.xyz` (same port). It is a thin client of the MCPify API (`API_URL`; on the server `http://api:4000`, see `apps/api`): the API owns tools, runs,…
- **portals**: Demo portals
- **recorder**: Record a task once
- **voice**: Sahayak voice client (C13 prep)
- **bench**: Everything runs in-process on random ports: the 3 demo portals, the API (scratch database `mcpify_bench`), the MCP server, and a real MCP client. Each flow: tool call → the bench answers every pause like a person would (approve; OTP from the portal's phone; CAPTCHA; demo…
- **agent-ready**: mcpify.js, the one script tag
- **compiler**: Recording → draft Tool (Semantic Step Contracts)
- **contracts**: Zod schemas and types for everything in `docs/01-CONTRACTS.md`.
- **engine**: The verified engine
- **llm**: The only place that calls Claude (Claude Haiku 5.5). `LLM_PROVIDER=bedrock` (default; Mantle client, `AWS_REGION`, `BEDROCK_MODEL_ID`) or `anthropic` (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL_ID`).
- **repair**: Verified Selective Repair (C12)

<!-- whackiest:begin problem -->
## Problem statement

#### Platform

web

#### Users
Everyone who has to fill forms on websites that have no API, mainly ordinary end users on their own laptop
(students, families, job seekers) using the MCPify Chrome extension side panel next to the website. Other audiences:
site owners (owner dashboard), the community that builds tools (MCPify Hub), AI agents (MCP), and hackathon judges
watching the demo (wHACKiest 2026, team khaos).

#### Product Purpose
MCPify turns a website that has no API into verified tools: a person records a task once, MCPify compiles it into a
tool contract (steps, risk class, checks), and agents, a voice assistant, WhatsApp, the browser extension, or the site
itself run it. Success: the form gets filled correctly and safely, the person stays in control of every send, and a
site redesign is repaired or stopped safely instead of silently breaking.

#### Positioning
Verified, deterministic form automation for legacy websites: every step is checked before and after, the final submit
always needs the person (Human Seal, or "Confirm and send" in the extension), no AI runs inside the run loop (about
0.7 s per run, 0 model calls), and self-repair handles redesigns. Works on any website with forms; government portals
are the running example.

#### Operating Context
- The extension is a Chrome MV3 **side panel** (about 360–420 px wide) next to the live website in the same tab.

…full text in `PRODUCT.md`.
<!-- whackiest:end problem -->

## Team khaos

| Role | Name |
|---|---|
| Lead | Chaithanya R |
| Member | Sinchana Jeppu |
| Member | Rohan N Karadigudd |
| Member | Subhash Kashyap K H |

<!-- whackiest:meta profile=8eda3a3ae5a5 generator=v1 · sections between whackiest:begin/end markers are regenerated; edit outside them, or delete a section's markers to own it -->
