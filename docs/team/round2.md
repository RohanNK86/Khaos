# Round 2 plan: offline hackathon (team khaos)

We were selected. This file is the plan for the offline round: what we deploy, what we add, who does what, and how the demo day runs.
Every Claude Code session: read `CLAUDE.md` first, then this file, then do **your section only** (folder ownership still applies). Event date: **TBD**; fill it in here when known.

---

## 1. Hosting decision: AWS box for the backend, Vercel for the dashboard

### Vercel
| Pros | Cons |
|---|---|
| Free (Hobby plan), zero server management | Runs code as **short-lived serverless functions**: no memory survives between requests |
| Automatic HTTPS, preview links, deploys on every push | Our 3 portals keep sessions, OTP texts (`/phone`), applications and Layout Lab state **in memory**, so on Vercel OTPs would not match, `/phone` would be empty and "check status" would not find the application |
| Perfect fit for Next.js, which our dashboard is | Making the portals stateless means moving all of that into a database: real extra work for no demo value |
| Fast global CDN | Cannot run our engine: Playwright + Chromium is too heavy for serverless functions, so the API, MCP server and runs cannot go there anyway |
| | Function time limits; long runs (OTP waits, CAPTCHA) don't fit |

### AWS (one EC2 box, `infra/docker-compose.prod.yml`)
| Pros | Cons |
|---|---|
| Normal long-running servers, so in-memory state works exactly like on our laptops | Costs money: `t3.large` is roughly $2/day while running (start it a day before the event, stop it after) |
| Already prepared: one command starts Postgres, API, MCP server, portals, voice page + automatic HTTPS (Caddy) | We manage it (updates, restarts, logs) |
| Chromium runs fine (needs the RAM of a `t3.large`) | Needs a domain + DNS records |
| Portals next to the MCP server, so runs are faster and don't depend on another provider | One box = one point of failure (mitigated by the local fallback on every laptop) |
| Matches the "AWS" story for judges (Bedrock/KMS/S3 later) | |

### Decision
- **AWS box:** Postgres + API + MCP server + 3 portals + voice page (everything stateful or running Chromium).
- **Vercel:** dashboard only (free, perfect fit). Its server code calls the API at `https://api.<domain>`.
- **Every laptop** can still run `pnpm demo:all` locally as the fallback if venue Wi-Fi fails.

---

## 2. What we add (and why)

| # | Feature | Why judges care | Owner(s) |
|---|---|---|---|
| A | **Owner login on the API** (write endpoints need a token) | Today the API has **no auth**: once public, anyone could approve/disable tools, start runs or spend our Claude credits via `/agent/step` | Subhash |
| B | **Public deployment** (AWS + Vercel) | Real URLs; judges open them on their own phones | Subhash, Sinchana |
| C | **"Add tool" in the dashboard**: record in the official's own browser via the extension → compile → review → Approve, no terminal | Shows onboarding as a product a government official can use | Subhash, Rohan, Chaitanya, Sinchana |
| D | **Profile vault in the extension**: opt-in, encrypted, local only | Direct answer to the judges' data-privacy question | Chaitanya |
| E | **"What MCPify stores" privacy page** in the dashboard | Makes the privacy answer showable on screen | Sinchana |
| F | **Kannada + Hindi voice** | Strong Karnataka-government angle | Sinchana |
| G | **Judge QR page**: scan → try it on your phone | People remember what they touch | Sinchana |
| I | **MCPify Hub**: community publishes tools, stars, installs into a personal MCP, fixes, request board, credits + leaderboard | ✅ built 30 Nov (Subhash's session, all folders) |
| H | **Demo stations, rehearsals, backup videos** | Reliability on the day | Everyone (Subhash leads) |

Out of scope for this round: new portals, new LLM features, Bedrock/KMS/S3 migration.

### The data answer we give judges (one line)
> "Your details stay on your own device, encrypted, and only if you choose to save them. Passwords, OTPs and card details are never stored anywhere, and the AI never sees your values."

---

## 3. New checkpoints

| ID | Name | Owner | Depends on |
|---|---|---|---|
| C20 | API owner auth + Layout Lab lock + `/agent/step` limit | Subhash | none |
| C21 | AWS box live on `<domain>` | Subhash | C20 |
| C22 | Dashboard on Vercel against the public API | Sinchana | C20, C21 |
| C23 | Compile endpoint in the API (`POST /recordings/:id/compile`) | Subhash | C24a |
| C24a | Compiler + recorder logic usable as a library from the API and the extension | Rohan | none |
| C24b | Extension recording mode → uploads a `Recording` | Chaitanya | C24a (stub allowed) |
| C25 | Dashboard "Add tool" flow | Sinchana | C23, C24b (stub allowed: today's copy-the-commands page) |
| C26 | Extension profile vault | Chaitanya | none |
| C27 | Privacy page | Sinchana | C26 (text can be written before) |
| C28 | Kannada + Hindi voice | Sinchana | C21 (public MCP URL) |
| C29 | Judge QR page | Sinchana | C21 |
| C31 | MCPify Hub (community tools) | Subhash | ✅ built: see `docs/01-CONTRACTS.md` §17 and DEMO step 8c |
| C30 | Station kits + 2 full rehearsals + backup videos | All | C21–C29 |

Subhash adds these rows to `docs/STATUS.md`; each owner then updates only their own rows. Contract changes (new endpoints, auth header) go into `docs/01-CONTRACTS.md` §17 by Subhash **before** others build against them.

---

## 4. Work per person

### Subhash: deployment, API, contracts, demo lead
1. **Contracts §17** (first, so others can build):
   - Auth: write endpoints need header `authorization: Bearer <OWNER_TOKEN>`; read endpoints stay open for the demo.
   - `POST /recordings/:id/compile` → `{ tool: Tool }` (status `draft`).
   - Extension recording upload uses the existing `POST /blobs` + `POST /recordings` (§7 `Recording`, no new fields).
2. **C20 auth:**
   - `OWNER_TOKEN` in `.env` / `.env.example`.
   - Fastify hook protecting POST endpoints (approve, disable, patch, repairs approve/reject, runs, compile, `/agent/step`). The MCP server and dashboard send the token.
   - Rate-limit `/agent/step`, set a real `LAB_TOKEN`, and **disable the Layout Lab on the public box** (Station 2 runs it locally only).
3. **C21 AWS:**
   - Buy the domain.
   - EC2 `t3.large` (Ubuntu 24.04, 30 GB, ports 22/80/443).
   - DNS A-records for `api`, `mcp`, `voice`, `scholarship`, `fees`, `buspass`; `app` points to Vercel instead.
   - `docker compose -f infra/docker-compose.prod.yml --env-file .env up -d --build`.
   - Remove the `dashboard` service from the prod compose and the `app.` line from the Caddyfile (dashboard moves to Vercel).
   - Set `PUBLIC_MCP_URL`, update the ElevenLabs agent, check `/health`.
4. **C23 compile endpoint:** the API calls Rohan's compiler as a library (import only), one Claude Haiku 5.5 call per compile, sensitive values redacted.
5. **Q&A:** add the privacy answer + the new features to `MCPify_QA_Master.md`, rebuild `qa-copilot.zip` for the team.
6. **C30 lead:** station assignment (section 5), rehearsal schedule, run `pnpm demo:reset` before each.
   - Turn the box on the day before the event.
   - **Stop it after.**

### Rohan: compiler, recorder, repair
1. **C24a:**
   - Export a programmatic `compileRecording(recording) → draft Tool` from `@mcpify/compiler` (no CLI, no file paths) so the API can call it.
   - Make the recorder's event-collapsing logic (`apps/recorder/src/collapse.ts` and friends) importable without Playwright or Node APIs, so the extension can reuse it in the browser and both produce the same `Recording`.
2. **Recording rules in that shared logic:** values of password/OTP/CAPTCHA/card fields are never kept, and fields are marked `sensitive` before upload.
3. **Live-demo hardening:**
   - The record → compile → approve flow must run without cuts. Write a 60-second script for it.
   - Self-repair (M1+M2 heal, M8 stop) must work headless on the box as well as locally.
   - Add tests for both.
4. Own **Station 2** (self-repair) on demo day.

### Sinchana: dashboard, portals, voice
1. **C22 Vercel:**
   - Deploy `apps/dashboard` (Vercel project, root `apps/dashboard`, pnpm workspace).
   - Env: `API_URL=https://api.<domain>` plus `OWNER_TOKEN` (server-side only, never sent to the browser).
   - Server actions (approve, continue, …) send the token.
2. **Portals on public URLs:** `API_URL` for the `mcpify.js` script tag; check all 3 portals plus `/phone` over HTTPS.
3. **C25 "Add tool" flow** on the existing Record page:
   - Pick site → name task → **Start recording** (opens the extension's recording mode).
   - Then wait for the upload → **Compile** (C23) → show step cards + risk badges → **Approve**.
   - Keep the copy-the-commands view as the fallback.
4. **C27 privacy page** "What MCPify stores": a table of what is stored where (our server: tools, runs, receipts, audit; your device: opt-in profile; nowhere: passwords, OTPs, cards).
5. **C28 Kannada + Hindi voice:**
   - Language settings on the ElevenLabs agent.
   - A few short tests only (free plan). Consider a paid month just for the event day.
6. **C29 judge QR page:** one page with QR codes to the scholarship portal, its `/phone` and the voice page.
7. Own **Station 3 (voice)** and **Station 8 (judges' phones)** on demo day.

### Chaitanya: extension, engine, agent-ready
1. **C24b recording mode:**
   - Opened from the dashboard (or the side panel): record clicks and fields in the official's tab using Rohan's shared logic.
   - Upload snapshots via `POST /blobs` and the recording via `POST /recordings` (with the owner token).
   - Hand the recording id back to the dashboard.
   - Stays dry run on non-demo sites.
2. **C26 profile vault:**
   - Opt-in "Save my details" with name, DOB, gender, mobile, email, college, course.
   - Encrypted with WebCrypto AES-GCM; the key comes from a short PIN (PBKDF2). Stored in `chrome.storage.local`.
   - **Never stored:** passwords, OTPs, CAPTCHA, card details, full Aadhaar.
   - The form in progress goes in `chrome.storage.session`: it survives a refresh and disappears when the browser closes.
   - "View / delete my data" button. Values are used only to fill the run's inputs; they never go to the LLM or our server storage.
   - Note: Chrome extensions have **no SQLite**; use `chrome.storage` (or IndexedDB).
3. **Real government site clip:** one India Post dry run with `--video`, hours apart from any other run.
4. Own **Station 4 (extension)** and **Station 7 (numbers + real site video)** on demo day.

---

## 5. Demo day: 8–9 laptops as stations

| # | Station | Runs against | Who |
|---|---|---|---|
| 1 | **Agent applies for the scholarship** (Claude Code → OTP from `/phone` → CAPTCHA → Application ID → verify receipt) | cloud | Subhash |
| 2 | **Site changes, MCPify heals** (Layout Lab M1+M2 heal → tool v2; M8 stops safely) | **local only**: the Lab changes the portal and would break every other station on the shared box | Rohan |
| 3 | **Voice** (English, then Kannada/Hindi) | cloud | Sinchana |
| 4 | **Extension user mode** + profile vault + forced dry run on any site | cloud | Chaitanya |
| 5 | **Government view**: dashboard → Sites (script tag) → **Add tool** live → Approve | cloud | Subhash / Rohan |
| 6 | **Trust**: signed receipt verification, audit log, privacy page | cloud | Sinchana |
| 7 | **Numbers + real site**: `bench/results/summary.md` (100/100 runs, ~0.7 s, 0 model calls) + India Post video | offline | Chaitanya |
| 8 | **Judges try it**: QR → portal / voice on their own phone | cloud | Sinchana |
| 8b | **MCPify Hub**: publish → health check → star → install into my MCP → verify → leaderboard | cloud (GitHub sign-in) | Subhash |
| 9 | **Spare**: backup videos of stations 1–3 + Q&A copilot | local | whoever is free |

Each station laptop: repo cloned, `pnpm install`, Playwright Chromium installed, `.env` with its owner's own keys, **and** a tested local fallback (`docker compose up -d && pnpm demo:all`).

### Before the event
- [ ] C20–C29 done and marked in `docs/STATUS.md`
- [ ] Rehearsal 1 (all stations, cloud) → fix what broke
- [ ] Rehearsal 2 (all stations, then switch two stations to local fallback mid-way)
- [ ] Backup videos recorded for stations 1, 2, 3
- [ ] Q&A master updated, copilot zip re-sent
- [ ] AWS box started the day before; `pnpm demo:reset` (local laptops) before doors open

### After the event
- [ ] Stop the AWS box, revoke `OWNER_TOKEN`, rotate any keys used on shared laptops
