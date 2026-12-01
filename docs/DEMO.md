# MCPify demo guide (full product)

## Once per laptop
```bash
git pull && corepack enable && pnpm install
pnpm --filter @mcpify/portals exec playwright install chromium
docker compose up -d                  # Postgres (Docker Desktop must be running)
```
`.env` (git-ignored) needs `ANTHROPIC_API_KEY` + `LLM_PROVIDER=anthropic` for the AI parts, `ELEVENLABS_API_KEY` for voice.

## Before every rehearsal and before the real demo
`pnpm demo:reset` (servers running): golden tools back to v1 (otherwise a repaired v2 already knows the renamed field and the repair moment won't happen), repairs cleared, portals and Layout Lab reset. Then open a **new** Claude Code chat.

## Start everything
```bash
pnpm demo:all        # API :4000, portals :5101-5103, MCP :4100, voice page :3100, dashboard :3000
```
Open tabs: **:4100** live run view · **:3000** dashboard · **:5101/phone** (the "phone") · **:5101/__lab** (Layout Lab).
Open **Claude Code in the repo root**, approve the `mcpify` MCP server once, check `/mcp` shows it connected.
Runs open a visible Chromium window that highlights every action (set `HEADLESS=1` to hide it).

## The demo (about 6 minutes)
1. **The legacy site (20 s)**: Portal 1, three pages, OTP, CAPTCHA, no API.
2. **Record once → tool (60 s)**:
   `pnpm --filter @mcpify/recorder record --site scholarship --task look_up_status --url http://localhost:5101/status` → look up an application → type `done`.
   `pnpm --filter @mcpify/compiler compile --recording <file printed>` (one Claude Haiku 5.5 call names everything) →
   `pnpm --filter @mcpify/mcp-server approve <draft printed>`. Show it in the dashboard → Tools (step cards, risk badges).
3. **The agent uses it (90 s)**, in Claude Code:
   > Use the mcpify tools to apply for the state scholarship for me. Name Asha Demo, born 12 April 2005, female, mobile 9876543210, email asha.demo@example.com, B.Sc 2nd year at Demo Government College, family income 1.8 lakh a year, OBC. I confirm the declaration is true.

   Confirm → OTP from `/phone` → CAPTCHA from the browser window → confirm → Application ID. Then: *"Verify the receipt"* and *"Check the status of that application"*.
4. **The site changes and MCPify heals (60 s)**: Layout Lab → tick **M1 + M2** (income label and id renamed). Ask for a **dry run** of the same application. The live view shows the income step fail, repair, and the same run carry on; the dashboard shows tool **v2** and the auto-applied repair (old step vs new step). Then tick **M8** (new required field) → MCPify **stops safely** and asks for a re-record. Reset the lab afterwards.
5. **Payments stay human (30 s)**: *"Pay my semester fee, student ID DEMO2026001"* → it asks you for password and card details itself (never stored), confirmation before Pay. Use dry run if short on time.
6. **One script tag (30 s)**: open `http://localhost:5101/?owner=1` → DevTools console `MCPify.tools` → tools registered with WebMCP. Dashboard → Sites shows the script tag.
7. **User mode on any site (30 s)**: Chrome → `chrome://extensions` → Developer mode → Load unpacked `apps/extension/dist`. On a non-demo site the side panel forces dry run and blocks every send.
7a. **Ask about this site (20 s)**: on `http://localhost:5101/` open the side panel → **Ask about this site**: *"What is the last date to apply?"* → answer from the page (31-12-2026), *"What documents do I need?"* → from the tool (income certificate). With an API key it is a short AI answer from those snippets; without one, the best matching sentences. Scroll down: **FAQ about this site**, built from the tools and the page.
7b. **Saved details + similar forms (40 s)**: in the extension, finish a dry run of the scholarship form → **"Save these details for next time?"** → PIN `2468` → saved, encrypted, only in this browser. Below it, **"Similar forms you may want to fill"** → *Fill this form* opens the status check (or the bus-pass renewal on its own site) already filled. Reopen the panel → fields stay empty until the PIN is typed. Settings → My saved details → Forget / Delete all. In Claude Code the same idea shows up after any finished run: *"Similar forms the user may also want…"*.
8. **Voice (optional)**: `pnpm voice:up` in another terminal, then talk on `http://localhost:3100`. Needs the one-time ElevenLabs MCP terms (see apps/voice/README.md). Keep it short on the free plan.
8b. **A real government site, dry run (20 s, best as a recorded clip)**: India Post "Calculate Postage" (no login, no CAPTCHA, no personal data; robots.txt allows normal pages):
   `pnpm --filter @mcpify/bench real-site run real-site/indiapost-postage --video` → a visible browser fills origin PIN, destination PIN and weight, verifies each, stops before "Calculate Postage", and the guard logs the blocked POST. Video: `bench/results/raw/videos/`. Max 3–4 runs in total; it is a real site.
8c. **MCPify Hub: community tools (60 s)**: dashboard → **Hub**.
   - **Publish:** sign in as `asha` (local sign-in; on the deployed box it is "Sign in with GitHub") → **Publish** → pick a compiled draft, add tags + dummy example inputs → Publish. The tool page shows the automatic **health check** (a dry run) turn ✔ passing and +50 credits.
   - **Use:** sign out, sign in as `ravi` → open the tool → **☆ Star** → **Install into my MCP** → **My MCP** shows a personal URL + the `claude mcp add` command. In that MCP the tool is `scholarship__apply_scholarship__asha`: until it is verified it only does **dry runs** (fills and checks, sends nothing).
   - **Trust:** as maintainer press **Verify** → full runs allowed. **Leaderboard** shows the credits; **Requests** lets anyone ask for a site and pays whoever builds it.
   - **Fixes:** when a site changes, anyone re-records, compiles and proposes the draft as a **fix**; the author accepts → the tool's next version, fixer earns credits.
   - Say it: *"Governments verify; the community scales it. Unverified tools can never send anything."*
   - **Its own site:** open `http://localhost:3000/hub?standalone=1` (deployed: `https://hub.<DOMAIN>`): Hub-only header, no owner menu, **For website owners →** goes back to the dashboard (`?standalone=0` turns the local view off). **Websites** tab = every site with its official + community tools.
   - **Owner adopts it:** dashboard → **Sites** → *Open catalog →* on the scholarship site (`/sites/site-scholarship`) → *From the Hub* → **Add to my website** on asha's tool (signed in to the Hub as a maintainer) → it is now an official approved tool (new id) in the MCP endpoint, `/sites/manifest` and mcpify.js; the Hub page shows **Adopted by the site owner ✓** and asha gets +75 credits.
8d. **Hub Q&A + AI explainer video (40 s)**: Hub → **Q&A**. Ask a question or a *tutorial request*, answer it from another account, vote ★ / 🙋 *I need this too*. At 3 votes the top question shows **🎬 Up next for an AI explainer video** → as maintainer **Generate** → about a minute later the thread has a recorded video (captions, optional read-aloud) made from the answers and the tool's steps. Make one before the demo, since recording takes as long as the video.
8e. **WhatsApp (60 s, optional)**: `pnpm whatsapp` + the n8n workflow → message the bot from a phone; it asks for details, sends the seal link and the CAPTCHA picture, and replies with the Application ID. Full setup and script: `docs/WHATSAPP.md`.
9. **Numbers (20 s)**: `bench/results/summary.md`: 100/100 runs, 0 model calls per run, layout-change table. Say only what it measured.

## If something breaks
| Problem | Fix |
|---|---|
| Claude Code doesn't see tools | `/mcp` → reconnect; check `curl localhost:4100/health` |
| "API not reachable" | `docker compose up -d`, restart `pnpm demo:all` |
| A portal looks changed | Layout Lab → Reset |
| Live run fails on stage | Play the backup video (record one after rehearsal) |
