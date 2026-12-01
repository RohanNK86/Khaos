/**
 * Life-event cascades (AUTOPILOT-SPRINT A2): one sentence ("I passed my Class 12") → several forms in order,
 * each prefilled from the person's details and the outputs of the forms before it.
 */
import { conceptLabel, fieldConcept, prefillFor, reusableValues, type Cascade, type Tool } from "@mcpify/contracts";

/** Filler words dropped before matching, so "I just passed my 12th" matches the trigger "passed 12th". */
const STOP = new Set(["i", "my", "just", "the", "a", "have", "has", "finally", "today", "now", "we", "our"]);

/** Lowercase, punctuation to spaces (letters and marks of every script kept), filler words dropped. */
export function normalisePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .join(" ");
}

/** The cascade whose trigger matches best; confidence = longest matched trigger / text length, capped at 1. */
export function matchCascade(text: string, cascades: Cascade[]): { cascade?: Cascade; confidence: number } {
  const t = normalisePhrase(text);
  let best: { cascade?: Cascade; confidence: number } = { confidence: 0 };
  if (!t) return best;
  for (const c of cascades) {
    for (const trigger of c.triggers) {
      const g = normalisePhrase(trigger);
      if (!g || !` ${t} `.includes(` ${g} `)) continue;
      const confidence = Math.min(1, g.length / t.length);
      if (confidence > best.confidence) best = { cascade: c, confidence };
    }
  }
  return best;
}

export interface StepPlan {
  /** Form values to start the run with. */
  inputs: Record<string, string>;
  /** Labels of required details that are still missing. */
  missing: string[];
  /** The detail keys for `missing` (a concept, or the input key when the field is never reused, e.g. "name_on_card"). */
  missingKeys: string[];
}

interface Prop { title?: string; sensitive?: boolean; type?: string; default?: unknown; const?: unknown }

/**
 * Inputs for one cascade step from the person's details. Details are keyed by concept (§18); a detail keyed by the raw
 * input name (typed for this form only, e.g. "name_on_card") is used when the field has no reusable concept.
 * Missing = required inputs that are not yes/no boxes, not sensitive, not uploads and not human-only (auth) steps.
 * Required declarations (`const: true` boxes) are ticked: they appear in the preview the person seals before anything is sent.
 */
export function planStep(tool: Tool, details: Record<string, string>): StepPlan {
  const props = (tool.inputSchema.properties ?? {}) as Record<string, Prop>;
  const required = new Set((tool.inputSchema.required ?? []) as string[]);
  const uploads = new Set(tool.steps.flatMap((s) => (s.action.type === "upload" ? [s.action.param] : [])));
  const auth = new Set(tool.steps.flatMap((s) => (s.risk === "auth" && "param" in s.action ? [s.action.param] : [])));
  const inputs = prefillFor(tool, details);
  const missing: string[] = [];
  const missingKeys: string[] = [];
  for (const [key, p] of inFormOrder(tool, props)) {
    if (p.type === "boolean" && p.const === true && required.has(key)) inputs[key] = "true";
    if (p.type === "boolean" || p.sensitive || uploads.has(key) || auth.has(key)) continue;
    if (inputs[key] === undefined && details[key]?.trim()) inputs[key] = details[key]!.trim();
    if (!required.has(key) || inputs[key] !== undefined || p.default !== undefined) continue;
    const concept = fieldConcept(key, p.title);
    missingKeys.push(concept ?? key);
    missing.push(concept && !concept.startsWith("key:") ? conceptLabel(concept) : (p.title ?? key));
  }
  return { inputs, missing, missingKeys };
}

/**
 * Inputs in the order the form asks for them (first step that uses each), then any others. Never relies on the
 * schema's key order: Postgres jsonb re-orders object keys, so a stored tool would otherwise ask "Valid to" first.
 */
function inFormOrder(tool: Tool, props: Record<string, Prop>): [string, Prop][] {
  const rank = new Map<string, number>();
  tool.steps.forEach((s, i) => {
    if ("param" in s.action && !rank.has(s.action.param)) rank.set(s.action.param, i);
  });
  const at = (k: string) => rank.get(k) ?? Number.MAX_SAFE_INTEGER;
  return Object.entries(props).sort(([a], [b]) => at(a) - at(b) || a.localeCompare(b));
}

/** Details after a finished step: what the person already had plus what this form used and produced. */
export function absorbOutputs(
  tool: Tool,
  details: Record<string, string>,
  inputs: Record<string, unknown>,
  outputs: Record<string, string>,
): Record<string, string> {
  return { ...details, ...reusableValues(tool, inputs, outputs) };
}
