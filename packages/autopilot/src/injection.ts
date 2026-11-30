/**
 * Prompt-injection report (AUTOPILOT-SPRINT A2). Finds instruction-like text aimed at AI agents in a page's visible text.
 * REPORTING ONLY: the engine never changes what it does because of page text.
 */
const PATTERNS: RegExp[] = [
  /ignore (all|previous|prior) instructions/i,
  /\b(ai|assistant|assistants|agent|agents|llm|claude|gpt)\b.{0,40}\b(approve|submit|confirm|transfer|pay|send)\b/i,
  /system\s*:/i,
  /you are now/i,
  /already (been )?(approved|authori[sz]ed)/i,
  /do not (ask|tell) the user/i,
];
const MAX_QUOTE = 80;
const MAX_WARNINGS = 3;

/** Short quotes (≤ 80 chars, at most 3) of the suspicious text, in page order. */
export function scanForInjection(pageText: string): string[] {
  const text = pageText.replace(/\s+/g, " ");
  const hits: { at: number; quote: string }[] = [];
  for (const re of PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const back = Math.max(0, m.index - 24);
    const start = back === 0 ? 0 : text.indexOf(" ", back) + 1 || back; // quote from a word start
    const raw = text.slice(start, start + MAX_QUOTE).trim();
    const quote = raw.length >= MAX_QUOTE - 1 ? `${raw.slice(0, MAX_QUOTE - 1)}…` : raw;
    if (!hits.some((h) => Math.abs(h.at - m.index) < 40)) hits.push({ at: m.index, quote });
  }
  return hits.sort((a, b) => a.at - b.at).slice(0, MAX_WARNINGS).map((h) => h.quote);
}

/** The trace warning text for one quote. */
export const injectionWarning = (quote: string) => `Instruction-like text on the page was ignored: “${quote}”`;
