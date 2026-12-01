---
version: 1
slug: "static-sidepanel-css"
primary_target: "static/sidepanel.css"
related_targets: ["src/sidepanel.ts"]
---

# Surface brief: MCPify extension side panel

Scope: the Chrome MV3 side panel (apps/extension: static/sidepanel.css, static/sidepanel.html, view markup in src/sidepanel.ts, src/ui.ts). Mode: Operate. Width 360-420 px, used for minutes at a time next to a live website. Presentation only: behaviour, data-* hooks and test-matched text stay; all extension tests pass. The look must be adoptable later by the dashboard and the Hub.

## Direction contract
THESIS: The form MCPify is filling is drawn as an OMR answer sheet: every step is a bubble row that fills solid when MCPify has verified it, and every value the person typed is in ballpoint blue. Refuses the grey extension panel with one blue accent, and the old cream/ink neo-brutalist look.
OWN-WORLD: White paper ground; dropout pink (#E5677F family) for rules, outlines, headings and the shell; carbon black (#141414) for filled bubbles and primary actions; ballpoint blue (#1F3FAE) only for the person's own values and focus; a soft pink wash (#FDEEF1) for areas that need the person; green only for "done/safe", red-orange only for "live/sends". System sans for all text, tabular numerals for counts, times and IDs; pill tabs outlined in pink, active tab filled pink.
STORY: The person sees at a glance which site they are on and whether anything can be sent, picks a tool, watches bubbles fill as steps are verified, and is stopped on a clearly marked "needs you" block before anything is sent; afterwards they can save details or open a similar form.
FIRST VIEWPORT: Header: MCPify wordmark left, run/site meta right, site origin under it, pink 2px rule below. Safety row (dry run, network guard) as two bubble toggles. Pill tabs (Tools, Radar, Chat, Settings). Tools tab: tool cards as answer blocks with fixed furniture (steps, sends/read-only); during a run the run sheet leads: numbered bubble rows (filled = verified, ringed in blue = now, empty = to do), value in blue at the right, then the "needs you" block with a black primary button.
FORM: OMR answer sheet, position 1 on the ordered list (chosen as IMPECCABLE'S PICK over the dealt direction); seed: b6bc98dfeefd4b5e
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
Signature interaction: a bubble fills with a short ink-press (scale 0.6 to 1, 140 ms, ease-out) the moment a step is verified; motion grammar: decisive 120-180 ms steps, no floating easing, all off under prefers-reduced-motion.
