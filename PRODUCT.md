# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Everyone who has to fill forms on websites that have no API, mainly ordinary end users on their own laptop
(students, families, job seekers) using the MCPify Chrome extension side panel next to the website. Other audiences:
site owners (owner dashboard), the community that builds tools (MCPify Hub), AI agents (MCP), and hackathon judges
watching the demo (wHACKiest 2026, team khaos).

## Product Purpose
MCPify turns a website that has no API into verified tools: a person records a task once, MCPify compiles it into a
tool contract (steps, risk class, checks), and agents, a voice assistant, WhatsApp, the browser extension, or the site
itself run it. Success: the form gets filled correctly and safely, the person stays in control of every send, and a
site redesign is repaired or stopped safely instead of silently breaking.

## Positioning
Verified, deterministic form automation for legacy websites: every step is checked before and after, the final submit
always needs the person (Human Seal, or "Confirm and send" in the extension), no AI runs inside the run loop (about
0.7 s per run, 0 model calls), and self-repair handles redesigns. Works on any website with forms; government portals
are the running example.

## Operating Context
- The extension is a Chrome MV3 **side panel** (about 360–420 px wide) next to the live website in the same tab.
- Tabs: Tools (site tools as cards, tool form, run timeline, "Ask about this site", FAQ, save details, similar forms),
  Radar (on-device service suggestions), Chat (describe the task in words), Settings (API address, saved details).
- A run fills the page step by step while the person watches; it pauses for confirmation, OTP and CAPTCHA.
- Dry run (fill and check, send nothing) and the network guard are forced on every site that is not a demo portal.
- Demo portals: scholarship :5101, fees :5102, bus pass :5103 (fictional, test data only).

## Capabilities and Constraints
- Presentation can change freely; behaviour cannot: the redesign must keep every `data-testid` / `data-*` hook and the
  texts the extension tests match, and all 39 extension tests must pass.
- No external fonts or CDNs (MV3 content security policy); no new runtime dependencies.
- The panel re-renders by replacing its DOM (`src/ui.ts` `mount`), so motion must not replay on every render.
- Saved details are encrypted with a PIN in `chrome.storage.local` and never leave the device; the UI must keep saying
  so plainly.
- Safety states must stay unmistakable: dry run vs live, network guard, confirmation before sending, blocked requests.

## Brand Commitments
- The product name **MCPify** stays.
- The new look must be adoptable later by the owner dashboard and the Hub (one system across apps).
- Everything else about the current look (cream/ink neo-brutalist with orange accent) may be replaced.

## Evidence on Hand
- Benchmarks: `bench/results/summary.md` (100/100 runs, ~0.7 s, 0 model calls per run).
- Real-site dry run: India Post "Calculate Postage" (bench/real-site).
- Screenshots of the current panel: scratchpad `ext-ui/after-*.png` (working material).
- No real users, testimonials or customers exist; never invent them.

## Product Principles
1. The person stays in control: nothing is sent without their explicit action.
2. Show, don't claim: every step is visibly checked and its state is visible.
3. Safe by default: dry run and guards are the resting state outside demo portals.
4. Private by default: personal details stay on the device unless the person chooses otherwise.
5. Works on any website: the UI never assumes a government context.
