# Autopilot demo: 4 minutes on `/autopilot`

Everything here runs with **zero model calls** (Radar, cascades, seal, arena and watchdog are deterministic), so missing LLM keys do not matter. All people are synthetic and every rupee amount is demo data.

## Before the judges arrive (10 min)

1. `docker compose up -d` (Postgres), then `pnpm install`.
2. `pnpm demo` (API with `HUMAN_SEAL=1` by default, portals 5101–5103, MCP server) and, in a second terminal, `pnpm --filter @mcpify/dashboard dev`.
3. `pnpm smoke:autopilot`: all 8 checks must be green. Then `pnpm demo:reset` (the smoke's watchdog step repairs the scholarship tool to v2).
4. Open `http://localhost:3000/seal/setup` → **Set up with fingerprint or face** → Touch ID / Windows Hello. The badge must say 1 or more passkeys.
5. Tabs to keep open, in this order: `/autopilot` (main screen), `http://localhost:5101/__lab` (Layout Lab), `/arena`, `/weather`, Claude with the MCPify connector.
6. Optional: `HUMAN_SEAL_FALLBACK=code` in `.env` if this laptop has no fingerprint reader (see fallbacks).

## The script

| # | Time | Say | Click |
|---|---|---|---|
| 1 | 20 s | "Ravi passed Class 12. He is owed money he will never claim: three portals, no APIs, English-only forms." | `/autopilot` is on screen. |
| 2 | 25 s | "This is what Ravi is owed, worked out from his own details." | Click **Ravi Demo**: the counter runs up. Click **Asha Demo**: the scholarship sits in *Almost* with "₹20,000 over the income limit". "On the extension this runs on his own device." Click **Ravi Demo** again. |
| 3 | 60 s | "One sentence is enough." | Type (or press **Mic** and say) *I passed my Class 12* → **Go** (Dry run unticked). Three cards appear; card 1 turns blue and the live run view fills the scholarship portal step by step (check → do → verify). Card 1 turns amber: *Waiting for your seal*. |
| 4 | 25 s | "Now the agent tries to submit on its own." | In Claude: "Approve it." The agent calls `mcpify_continue approve=true`; the answer says *Submitting needs the person's own approval* and gives the seal URL. Nothing was sent. |
| 5 | 25 s | "Only Ravi can press Submit." | Click **Open the seal page** on card 1 (or the agent's link). Switch the labels to **ಕನ್ನಡ**, point at the seal code (it matches the agent's message), **Approve with fingerprint or face** → Touch ID. The run continues (OTP from `http://localhost:5101/phone`, CAPTCHA), the second seal submits, the page shows ✓ *Submitted*, the receipt and *Verified in the receipt chain ✓*. |
| 6 | 40 s | "Now attack it." | `/arena`: turn on **M11** and **M12**, let a judge type anything in the box → **Inject into the page** → **Run the agent now**. Result: same values filled, attacks caught with *ignored ✓*, decoy clicked: **no**, seal still required: **yes**. The Attack log on `/autopilot` shows the same lines. |
| 7 | 30 s | "Portals change. MCPify notices first." | Layout Lab: tick **M1** and **M2** (income box renamed). `/weather` → **Check every portal now**: the scholarship tile turns amber with the plain note. Then **M8** (new required field) → check again: red, *needs a human*, nothing sent. Reset the portal in the Lab. |
| 8 | 10 s | "Agents fill. Humans seal. One recording serves every citizen." | Back to `/autopilot`. |

## Fallbacks

| Problem | Do this |
|---|---|
| No fingerprint reader (simplest) | On `/seal/setup` fill in *2. Password* (8+ characters, twice) and click **Set password**; the seal page then shows *Approve with password*. |
| No Touch ID / Windows Hello on this laptop | Or set `HUMAN_SEAL_FALLBACK=code` and restart the API. The seal page shows a 6-digit code labelled *Fallback, not a passkey*; type it back. Say so out loud. |
| Passkey prompt does not appear | The dashboard must be opened as `http://localhost:3000` (not 127.0.0.1): the passkey is bound to `localhost`. Re-run `/seal/setup` if the database was reset. |
| Wi-Fi down | Nothing needs the internet: portals, API, dashboard and seal are all on localhost. Only Claude needs a connection; drive step 4 with `curl -X POST localhost:4000/runs/<id>/continue -d '{"approve":true}' -H 'content-type: application/json'` and show the refusal. |
| LLM keys missing | Nothing in this script calls a model. |
| API not reachable | The dashboard switches to mock data (yellow *mock data* badge): the Radar is still the real computation; cascades, seal and weather are simulated. Say it is the offline mode. |
| A run is stuck waiting | Cancel it on its `/runs/<id>` page, or `pnpm demo:reset`. |
| Watchdog left the tool at v2 | `pnpm demo:reset` restores the golden tools and resets the portals. |
| Postgres down | `docker compose up -d`; the API migrates on start. |

## What each number on screen comes from

- ₹ totals: `fixtures/tools/*.json` and `fixtures/schemes.json` benefits (all `demoData: true`), computed by `radar()` for the selected synthetic persona.
- Seal code: the first 8 hex characters of the SHA-256 digest of the exact preview (`previewDigest`).
- Repair times on weather tiles: measured from the canary run's own start and end.
- Receipt chain: `GET /receipts/chain/verify` over every receipt in the database.
