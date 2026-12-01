# STATUS board

Each person edits **only their own rows**. Status: ⬜ todo · 🟡 in progress · ✅ done · ⛔ blocked.
When marking ✅, fill in the short commit hash and date. Always `git pull --rebase` before editing.

| ID | Name | Owner | Status | Commit | Date | Notes |
|---|---|---|---|---|---|---|
| C0 | Repo scaffold | Subhash | ✅ | 0f88344 | 2026-11-25 | |
| C1 | Contracts package | Subhash | ✅ | dcf2cbb | 2026-11-25 | zod v4 |
| C2 | Portal 1 + /__lab | Sinchana | ✅ | 17e22ef | 2026-11-25 | built by Subhash's session; M1–M5, M7–M10 |
| C3 | Recorder | Rohan | ✅ | b3f6554 | 2026-11-26 | recorder: programmatic + CLI, snapshots, dry-run guard |
| C4 | Engine + PlaywrightDriver (golden tool passes) | Chaitanya | ✅ | 05e4f61 | 2026-11-25 | built by Subhash's session |
| C5 | API core | Subhash | ✅ | 1d14fed | 2026-11-26 | Fastify + Drizzle/Postgres, all §11 endpoints + list endpoints |
| C5b | llm + storage packages | Subhash | ✅ | f823066 | 2026-11-26 | llm (Bedrock Mantle / Claude API; mocked until keys) + storage (local Ed25519; KMS/S3 later) |
| C6 | Compiler | Rohan | ✅ | b3f6554 | 2026-11-26 | rules pass verified end to end; LLM pass mocked until keys |
| C7 | MCP server end-to-end | Subhash | ✅ | 1d14fed | 2026-11-26 | MCP server proxies to the API |
| C8 | Dashboard | Sinchana | ✅ | 475ea0f | 2026-11-26 | Next.js dashboard, checked on mock and real API |
| C9 | DomDriver + extension + dry-run guard | Chaitanya | ✅ | fd796ea | 2026-11-26 | DomDriver + MV3 extension + DNR dry-run guard |
| C10 | mcpify.js WebMCP script tag | Chaitanya | ✅ | fd796ea | 2026-11-26 | mcpify.js registers tools with WebMCP / MCP-B |
| C11 | Layout Lab M1–M10 | Sinchana | ✅ | ee02ae0 | 2026-11-26 | M1–M10 all implemented |
| C12 | Selective repair | Rohan | ✅ | 75c876b | 2026-11-26 | self-repair inside live runs; M1+M2 and M9 heal, M6/M8 stop safely |
| C13 | Voice via ElevenLabs | Sinchana | ✅ | 32d55f6 | 2026-11-27 | voice → ElevenLabs agent → tunnel → MCPify works (English); Kannada/Hindi tests pending |
| C14 | Signed receipts | Subhash | ✅ | 987b900 | 2026-11-25 | local Ed25519 (KMS after demo) |
| C15 | Portals 2 and 3 + tools | Sinchana | ✅ | ee02ae0 | 2026-11-26 | Portals 2 + 3 + 3 golden tools |
| C16 | Benchmarks | Subhash | 🟡 | 807bd36 | 2026-11-26 | MCPify measured (5 flows × 20); computer-use baseline needs a key |
| C17 | Real gov sites dry-run | Chaitanya | 🟡 | | 2026-11-27 | India Post Calculate Postage: dry run verified (4 steps, POST blocked, nothing sent); 1 site so far |
| C18 | Public deployment | Subhash | 🟡 | 27a58c7 | 2026-11-26 | deploy files ready in infra/; not deployed (on hold) |
| C31 | MCPify Hub (community tools) | Subhash | ✅ | 202e74a | 2026-11-30 | publish, health checks, stars, installs, personal MCP, fixes, requests, credits; GitHub sign-in (needs an OAuth app) |
| C32 | Similar-form suggestions + extension saved details | Subhash | ✅ | aa53d97 | 2026-11-30 | MCP suggestions; encrypted opt-in PIN vault in the extension; prefill |
| C33 | Ask about this site + FAQ (extension); Hub Q&A + AI explainer videos | Subhash | ✅ | eb67c3c | 2026-12-01 | local search + grounded Haiku answer; questions, answers, votes, credits; top question → recorded .webm explainer |
| C19 | Integration freeze | All | ⬜ |  |  | full rehearsal with the team |
| A1 | Contracts v1.5 + STATUS rows | Subhash | ✅ | a37cb36 | 2026-12-01 | contracts v1.5 + previewDigest; tests pass |
| A2 | packages/autopilot (radar, cascades, conflicts, injection scan) | Chaitanya | ✅ | 82fbf1b | 2026-12-01 | radar, cascades, conflicts, injection scan; 21 tests |
| A3 | Engine: preview digest + injection warnings | Chaitanya | ✅ | 33ca3a3 | 2026-12-01 | digest + seal on needs; warnings never change actions (test); golden tool passes on Portal 1 |
| A4 | Fixtures: eligibility, benefits, cascades, personas | Chaitanya | ✅ | a0d949b | 2026-12-01 | Ravi ₹15,600 (test); class12 cascade, 4 listing-only schemes, 3 synthetic personas |
| A5 | Human Seal API + run-manager gate | Subhash | 🟡 | 8fe0853 | 2026-12-01 | seal gate verified end to end on Portal 1 with a software passkey (seal.unit.test.ts, no DB); HTTP test seal.test.ts needs Postgres, not run yet; Touch ID manual check pending |
| A6 | Cascades + Radar API + MCP tools | Subhash | 🟡 | 3621927 | 2026-12-01 | cascade on all 3 portals verified (cascades.unit.test.ts, no DB); HTTP test autopilot.test.ts needs Postgres, not run yet |
| A7 | Receipt chain | Subhash | 🟡 | 0b19fac | 2026-12-01 | chain verified in storage tests (edit middle → brokenAt third); DB test chain.test.ts needs Postgres, not run yet |
| A8 | Injection Arena in the portals (M11, M12, /__lab/inject) | Sinchana | ✅ | b3abd9a | 2026-12-01 | M11, M12, /__lab/inject; arena Playwright test passes with warnings |
| A9 | Dashboard: /seal, /autopilot, /weather, /arena | Sinchana | 🟡 | 38d33f6 | 2026-12-01 | build passes; all pages render on mock with no console errors; seal flow driven in headless Chromium; Touch ID / Windows Hello manual check pending |
| A10 | Watchdog: canary inputs + plain repair notes | Rohan | ✅ | 944985c | 2026-12-01 | canaryInputs, explainRepair, healthFromRun; 9 tests (M1+M2 amber, M6 red, clean green) |
| A11 | Watchdog scheduler in the API | Subhash | 🟡 | b90ff3d | 2026-12-01 | M1+M2 amber → reset green, M8 red verified with real self-repair (watchdog.unit.test.ts, no DB); HTTP test watchdog.test.ts needs Postgres, not run yet |
| A12 | Extension: vault v2 + on-device Radar + conflicts | Chaitanya | 🟡 | 61395ef | 2026-12-01 | vault v2 + migration + radar view model tests pass; build:web passes; manual load-unpacked check and extension e2e (needs full Chromium) pending |
| A13 | End-to-end smoke test + demo rehearsal script | Rohan | 🟡 | 390d2f0 | 2026-12-01 | pnpm smoke:autopilot written; not yet run against a live API (needs Postgres); must be green on two laptops |
