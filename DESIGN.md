---
name: MCPify
description: Verified form automation, drawn as an OMR answer sheet that fills itself while the person watches.
colors:
  paper: "#FFFFFF"
  dropout-pink-ink: "#C2405A"
  dropout-pink: "#E5677F"
  pink-rule: "#F3CDD5"
  pink-hairline: "#F8E3E8"
  pink-wash: "#FDEEF1"
  carbon: "#141414"
  carbon-lift: "#2B2B2B"
  ink-text: "#1D1B1E"
  muted-graphite: "#5E5A63"
  faint-graphite: "#8E8893"
  neutral-line: "#ECE3E6"
  control-line: "#D9CFD3"
  ballpoint-blue: "#1F3FAE"
  ballpoint-wash: "#EEF1FC"
  done-green: "#1E7A3C"
  done-wash: "#E8F5EC"
  done-line: "#B9DFC5"
  live-orange: "#C2410C"
  live-wash: "#FFF1E8"
  live-line: "#F5C9AE"
  failed-red: "#B42318"
  failed-wash: "#FDECEA"
  failed-line: "#F4C3BD"
  caution-wash: "#FFF6DD"
  caution-line: "#F1D88F"
typography:
  display:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  wordmark:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "17px"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  title:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "14.5px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  body-small:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  label:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "11.5px"
    fontWeight: 600
    lineHeight: 1.4
    fontFeature: "tnum"
  data-mono:
    fontFamily: "ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.2
  step-number:
    fontFamily: "ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.64
rounded:
  sm: "6px"
  md: "10px"
  lg: "12px"
  checkbox: "4px"
  pill: "999px"
spacing:
  xs: "6px"
  sm: "8px"
  md: "10px"
  lg: "12px"
  gutter: "14px"
components:
  button-primary:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    padding: "7px 14px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.carbon-lift}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-text}"
    rounded: "{rounded.sm}"
    padding: "7px 14px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.dropout-pink-ink}"
    rounded: "{rounded.sm}"
    padding: "7px 8px"
  button-ghost-hover:
    backgroundColor: "{colors.pink-wash}"
  button-small:
    rounded: "{rounded.sm}"
    padding: "4px 11px"
    height: "32px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ballpoint-blue}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
    height: "38px"
  tab:
    textColor: "{colors.dropout-pink-ink}"
    typography: "{typography.body-small}"
    rounded: "{rounded.pill}"
    padding: "5px 4px"
    height: "32px"
  tab-active:
    backgroundColor: "{colors.dropout-pink-ink}"
    textColor: "{colors.paper}"
  chip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted-graphite}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 8px"
    height: "20px"
  chip-sends:
    backgroundColor: "{colors.live-wash}"
    textColor: "{colors.live-orange}"
  card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.lg}"
    padding: "14px"
  tool-card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.lg}"
    padding: "12px 14px"
  need-block:
    backgroundColor: "{colors.pink-wash}"
    rounded: "{rounded.lg}"
    padding: "14px"
  bubble:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    size: "18px"
  bubble-filled:
    backgroundColor: "{colors.carbon}"
  header-band:
    backgroundColor: "{colors.dropout-pink-ink}"
    textColor: "{colors.paper}"
    padding: "14px 14px 12px"
---

# Design System: MCPify

## Overview

**Creative North Star: "The OMR Answer Sheet"**

Every form MCPify fills is drawn as an optical-mark answer sheet. The paper is white; the sheet's printed furniture (header band, rules, outlines, empty bubbles, headings, tabs) is in dropout pink, the colour a scanner is built to ignore. What the machine has verified is marked in carbon black, solid and final. What the person wrote is in ballpoint blue. A glance down the sheet answers the only questions that matter in a run: which steps are verified, which one is happening now, what is mine, and where I am needed.

The system is dense and operational: a 360–420 px side panel read for minutes at a time next to a live website. It is quiet by default (paper, pink hairlines, one soft shadow) and loud only where state is: carbon fills, the pink "needs you" wash, and the narrow semantic colours for done, live and failed. It rejects the grey extension panel with one blue accent, and the previous cream/ink neo-brutalist look.

The world is built for Chrome MV3 and must travel to the owner dashboard and the Hub, so everything is self-contained: system fonts, no external fonts or CDNs, icons drawn as CSS masks from inline SVG. Presentation never changes behaviour; every `data-*` hook stays.

**Key Characteristics:**
- White paper ground with dropout-pink printed furniture.
- The bubble is the signature: empty pink ring, carbon fill when verified.
- Carbon black means verified, or the one primary action.
- Ballpoint blue means the person's own values and keyboard focus, nothing else.
- System sans with tabular numerals everywhere; mono only for data.
- Short, decisive motion that plays once and disappears under reduced motion.

## Colors

A printed answer sheet: pink furniture on white paper, carbon for marks, blue for handwriting, and three narrow signal colours.

### Primary
- **Dropout Pink Ink** (#C2405A): the sheet's printed shell. The header band, headings that name a pink-furnished block, tab labels and the active tab fill, ghost buttons, step numbers, icons in card titles. It is the accessible-contrast member of the pink family and the only pink used for text.
- **Dropout Pink** (#E5677F): outlines that invite a mark. Empty bubbles, checkbox outlines, the "needs you" border, tool-card hover border, chevrons and empty-state icons. Never text.
- **Pink Rule** (#F3CDD5): card and tool-card borders, the tab track outline, chip outlines, section dividers.
- **Pink Hairline** (#F8E3E8): the faintest printed line. Timeline row rules and the vertical margin rule behind the bubble column, toggle separators, FAQ rules, progress track.
- **Pink Wash** (#FDEEF1): the area that needs the person. The "needs you" block, the awaiting step row, AI-answer panels, ghost and tab hover.

### Secondary
- **Carbon** (#141414): the filled mark. Verified bubbles, checked checkboxes and safety bubbles, the progress fill while running, the primary button, the radar total tile. **Carbon Lift** (#2B2B2B) is the primary button's hover only.
- **Ballpoint Blue** (#1F3FAE): the person's handwriting. Every value they typed or chose (inputs, selects, step values at the right of a bubble row, the confirm sheet's values, saved details, their chat messages), links, the caret, selection, and every focus ring. **Ballpoint Wash** (#EEF1FC) is the current step row and the person's chat bubble; the focus halo is the same blue at 18 % alpha.

### Tertiary (signal colours)
- **Done Green** (#1E7A3C, wash #E8F5EC, line #B9DFC5): done and safe only. "Nothing is sent" pill, succeeded and dry-run-complete status, finished progress, prefilled fields, outputs, the network-guard shield, "from API" badge.
- **Live Orange** (#C2410C, wash #FFF1E8, line #F5C9AE): live or sends only. The "sends · asks you first" chip, the live safety pill and the live safety card's top wash.
- **Failed Red** (#B42318, wash #FDECEA, line #F4C3BD): failed only. Failed bubbles (with a white cross), failed/error/cancelled status, field errors, the "why" line, system chat messages.
- **Caution Amber** (wash #FFF6DD, line #F1D88F, text #7A5300): near matches and conflicts only. The demo-portal and warning badges, field conflicts, "near" radar cards.

### Neutral
- **Paper** (#FFFFFF): ground, cards, inputs, empty bubbles. Text on carbon, pink-ink and the header band.
- **Ink Text** (#1D1B1E): body text and headings outside pink blocks.
- **Muted Graphite** (#5E5A63): secondary text, pending step rows, read-only chips, dt labels.
- **Faint Graphite** (#8E8893): skipped bubbles, stopped progress, disabled input text.
- **Neutral Line** (#ECE3E6): borders of neutral, non-sheet containers (answers, similar forms, radar cards, chat bubbles).
- **Control Line** (#D9CFD3, hover #C9BCC2): button and input borders. Currently written as literals in the stylesheet, not a custom property.

### Named Rules
**The Handwriting Rule.** Ballpoint Blue appears only on what the person entered and on keyboard focus. Empty selects and date inputs stay neutral; a system value is never blue.

**The Carbon Mark Rule.** Carbon fills mean "verified" or "the one thing to press". Never use carbon as a decorative fill or a second button style.

**The Dropout Rule.** Pink is furniture, plus one state: "in progress / needs the person" (the running status pill, the awaiting row, the needs-you wash). It never reports success, failure or risk; those belong to green, red and orange, each used for its one meaning.

## Typography

**Display Font:** system-ui (with -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, Arial, sans-serif)
**Body Font:** the same system sans stack
**Label/Mono Font:** ui-monospace (with SF Mono, Menlo, Consolas, monospace), for data only

**Character:** One plain system sans carries everything, set with tabular numerals on the body so counts, dates and progress never jitter. Mono is the machine's typewriter, reserved for data the person may need to read character by character.

### Hierarchy
- **Display** (800, 28px, -0.02em): the radar total count on the carbon tile; the only large number.
- **Wordmark** (800, 17px, -0.01em): "MCPify" in the header band, preceded by a white bubble ringed in the band colour.
- **Headline** (700, 16px, 1.25): card and run-sheet headings (h2).
- **Title** (700, 14.5px, 1.25): section and block headings (h3); tool-card titles run at 15px/700.
- **Body** (400, 14px, 1.5, tabular): default text, inputs, buttons (600).
- **Body Small** (13px): field labels (600), muted text, timeline rows, tab labels (600), definition lists.
- **Label** (600–700, 11.5–12px): chips, badges, status and safety pills, small notes.
- **Data Mono** (12.5px, also 12px in lists, 16px with 0.12em tracking for OTP entry): site origin, step numbers (600, 11px), blocked-request URLs, output IDs.

### Named Rules
**The Typewriter Rule.** Mono is for data only: origins, step numbers, IDs, request URLs, the OTP field. Never for headings, labels or decoration.

**The Tabular Rule.** Numerals are tabular everywhere (set once on the body). Do not switch to proportional figures for any count, time or ID.

## Layout

A single column at panel width (360–420 px; max 560 px centred if wider) with a 14 px side gutter. The header band bleeds to the panel edges (negative 14 px margins). Blocks stack with a 14 px gap; inside a card, children are separated by 12 px; small groups use 6, 8 and 10 px. The tool form's action bar is sticky at the bottom of its card on a 96 % white, blurred strip with a pink hairline above.

The run sheet is a grid per row: 22 px step number, 18 px bubble, the step text, and the person's value right-aligned (truncated at 130 px). A vertical pink hairline at 33 px runs behind the bubble column like the printed margin of an answer sheet. Lists of definitions use a two-column grid (label / value).

The panel re-renders by replacing its DOM, so entrance motion is opt-in per element (`data-enter`) and plays once.

## Elevation & Depth

Mostly flat paper. Depth comes from pink rules and washes; shadows are soft, low and tinted warm (plum-brown), never hard or offset.

### Shadow Vocabulary
- **Sheet** (`box-shadow: 0 1px 2px rgba(70,25,40,.06), 0 2px 6px -2px rgba(70,25,40,.08)`): resting cards, tool cards, the "needs you" block, hovered similar-form rows.
- **Lifted** (`box-shadow: 0 2px 4px rgba(70,25,40,.06), 0 10px 24px -10px rgba(70,25,40,.22)`): hovered tool cards only.

### Named Rules
**The Paper Rule.** Surfaces lift only from Sheet to Lifted, and only in response to hover on a pickable card. No other elevation exists.

## Shapes

Gently rounded rectangles for paper (6 px controls and inner panels, 10 px inner containers and the run sheet, 12 px cards), full circles for every mark (bubbles, status dots, the wordmark bubble), and full pills for anything that labels or switches (tabs, chips, badges, status). Checkboxes are 4 px answer boxes. Borders are 1 px; marks and the "needs you" block use 1.5 px; current-step bubbles use 2 px. Dashed borders mean "not here / skipped": skipped bubbles, not-found answers, disabled chat.

Icons are 24-grid line icons (1.75 stroke, round caps and joins) stored as inline SVG data URIs in `:root` and painted with `mask` on `currentColor`, so they take the text colour. No emoji, no icon fonts, no external images.

## Components

### Buttons
Plain and confident; one carbon button per view.
- **Shape:** gently rounded (6px), min height 36px (32px small).
- **Primary:** carbon fill, white text, 600 weight, 7px 14px; hover carbon lift.
- **Secondary:** paper with control-line border, ink text; hover #F8F4F6 with #C9BCC2 border.
- **Ghost:** transparent, pink-ink text, 8px inline padding; hover pink wash.
- **Press / Focus:** 1px press-down translate; 2px ballpoint outline at 2px offset. Disabled at 45 % opacity; busy buttons keep full opacity with a spinner.

### Chips (fixed furniture)
- **Style:** 20px-tall pill, 11.5px/600, paper with pink-rule outline, muted text.
- **Variants:** "N steps" (neutral), "sends · asks you first" (live orange wash), "read only" (neutral line on #F6F3F4). A tool card always carries a step count and exactly one of sends / read only, in that order.

### Cards / Containers
- **Corner Style:** 12px.
- **Background:** paper.
- **Shadow Strategy:** Sheet at rest (see Elevation).
- **Border:** 1px pink rule.
- **Internal Padding:** 14px; 12px between children.

### Inputs / Fields
- **Style:** paper, 1px control-line border, 6px radius, 8px 10px padding, 38px min height; text in ballpoint blue. Labels 13px/600 ink above; help text 12px muted.
- **Focus:** ballpoint border with a 3px blue halo at 18 % alpha.
- **States:** prefilled fields go done-green wash and line; errors go failed-red border and wash with a 12.5px/600 red message; disabled #F6F3F4 with faint text.
- **Checkboxes:** 18px answer boxes, 1.5px pink outline, carbon fill and white tick when checked.

### Navigation (pill tabs)
- A pill track with a 1px pink-rule outline and 3px inset holds four equal tabs (Tools, Radar, Chat, Settings), 13px/600 pink-ink labels.
- The active tab is marked by a separate pink-ink pill indicator that slides under the labels (200 ms, ease-out) when the tab changes; the active label turns white. Hover is pink wash; focus is an inset ballpoint outline.

### Tool card (answer block)
A whole-card button: title row (15px/700) with a pink chevron at the right, a two-line clamped muted description, then the furniture chips. Hover moves border to dropout pink, shadow to Lifted, and nudges the chevron 3px right in pink-ink.

### Run sheet and the Bubble (signature)
The run sheet is a pink-ruled, 10px-rounded list of numbered bubble rows under a status pill and a carbon progress bar (6px, pink-hairline track; green when done, red when failed, faint when stopped).
- **Empty bubble:** 18px circle, 1.5px dropout-pink ring, paper fill. To do.
- **Filled:** carbon fill and border; when a step becomes verified the fill arrives with a 140 ms ink-press (scale 0.6 → 1 with a fading carbon ripple).
- **Half-filled:** carbon ring, left half carbon. The dry run stopped here; nothing past it was sent.
- **Current:** 2px ballpoint ring on paper, row in ballpoint wash, gently pulsing ring.
- **Awaiting the person:** pink-ink ring, row in pink wash.
- **Skipped:** dashed faint ring; step text struck through in muted.
- **Failed:** failed-red fill with a white cross; a red "why" line under the step.

### "Needs you" block
Confirmation, OTP and CAPTCHA stops. Pink wash card with a 1.5px dropout-pink border, a pink-ink heading led by a line alert icon, a white definition sheet of what will be sent (values in ballpoint blue), and the single carbon primary button. The OTP field is mono at 16px with 0.12em tracking.

### Header band
Pink-ink band bleeding to the panel edges with a faint white 12px dot grid, the wordmark and run/site meta on one line, the site origin in mono beneath it led by a status dot.

### Safety toggles
Dry run and network guard are answer bubbles, not switches: 22px pink rings that fill carbon with a white tick and the same ink-press when on. The safety card's border goes green when safe and orange (with a top wash) when live.

## Do's and Don'ts

### Do:
- **Do** put every value the person typed or chose in Ballpoint Blue (#1F3FAE), and nothing else except links, caret and focus.
- **Do** mark verification with a carbon (#141414) bubble that ink-presses in over 140 ms, once, when the step becomes verified.
- **Do** keep each signal colour to its single meaning: green done/safe, orange live/sends, red failed, amber near/conflict.
- **Do** give every tool card its fixed furniture chips: step count, then sends or read only.
- **Do** keep motion at 120–180 ms on `cubic-bezier(.16,1,.3,1)` for state changes (tab slide 200 ms, progress fill 260 ms), play entrances once per element, and remove all animation and transition under `prefers-reduced-motion`.
- **Do** draw icons as inline-SVG line icons painted through `mask` on `currentColor`.
- **Do** use mono only for origins, step numbers, IDs, request URLs and the OTP field.

### Don't:
- **Don't** load external fonts, CDNs or remote images; the extension runs under MV3's content security policy.
- **Don't** use emoji or glyph characters as icons.
- **Don't** use pink to report success, failure or risk; beyond furniture it only means "in progress / needs the person".
- **Don't** add a second carbon button to a view, or use carbon as decoration.
- **Don't** colour system-supplied values blue, and don't leave the person's own values neutral.
- **Don't** use hard offset shadows or heavy black borders; the cream/ink neo-brutalist look is retired.
- **Don't** remove or rename any `data-testid` / `data-*` hook or test-matched text when restyling.
