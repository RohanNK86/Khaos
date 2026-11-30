/**
 * Field concepts: the same personal detail across different forms ("applicant_name", "student_name" → "name").
 * Used for "similar forms" suggestions after a run and for the extension's saved details (01-CONTRACTS §18).
 */
import type { Tool } from "./schemas.js";

/** Never reused or saved, whatever the field is called: secrets, money details, ID numbers, consent. */
const NEVER = /(pass(word|wd|code)|otp|captcha|cvv|card|\bpin\b|aadha+r|\bpan\b|account|ifsc|upi|bank|declar|confirm|consent|agree|signature)/;

/** Ordered: the first match wins (e.g. "institution_name" is an institution, not a name). */
const RULES: [concept: string, label: string, test: RegExp][] = [
  ["date_of_birth", "Date of birth", /date_of_birth|\bdob\b|birth/],
  ["institution", "Institution / college", /institution|college|school|university/],
  ["name", "Name", /(^|_| )(applicant|student|full|candidate|your)?[_ ]?name$/],
  ["mobile", "Mobile number", /mobile|phone/],
  ["email", "Email", /e-?mail/],
  ["gender", "Gender", /gender|\bsex\b/],
  ["course", "Course", /course|programme|program|degree/],
  ["year_of_study", "Year of study", /year_of_study|study_year|class_year/],
  ["annual_income", "Family income", /income/],
  ["category", "Category", /category|caste/],
  ["student_id", "Student ID", /student_id|roll_?(no|number)|enrol|\busn\b/],
  ["application_id", "Application ID", /application_(id|no|number)/],
  ["pass_number", "Pass number", /pass_(number|no)/],
  ["address", "Address", /address/],
  ["pincode", "PIN code", /pin_?code|postal/],
  ["route", "Route", /^route$/],
];

const LABELS = new Map(RULES.map(([c, l]) => [c, l]));

interface Prop { title?: string; sensitive?: boolean; type?: string; enum?: unknown[] }

/** The concept of an input (or output) key, or null when it must never be reused. Unknown keys match only the same key. */
export function fieldConcept(key: string, title = ""): string | null {
  const k = key.toLowerCase();
  if (NEVER.test(k) || NEVER.test(title.toLowerCase())) return null;
  for (const [concept, , re] of RULES) if (re.test(k)) return concept;
  return `key:${k}`;
}

export function conceptLabel(concept: string): string {
  return LABELS.get(concept) ?? concept.replace(/^key:/, "").replaceAll("_", " ");
}

function props(tool: Tool): Record<string, Prop> {
  return (tool.inputSchema.properties ?? {}) as Record<string, Prop>;
}

const uploadParams = (tool: Tool) => new Set(tool.steps.flatMap((s) => (s.action.type === "upload" ? [s.action.param] : [])));

/** Inputs whose values may be reused: not sensitive, not files, not yes/no consent boxes, not on the never list. */
export function reusableInputs(tool: Tool): { key: string; concept: string }[] {
  const uploads = uploadParams(tool);
  const auth = new Set(tool.steps.flatMap((s) => (s.risk === "auth" && "param" in s.action ? [s.action.param] : [])));
  return Object.entries(props(tool)).flatMap(([key, p]) => {
    if (p.sensitive || p.type === "boolean" || uploads.has(key) || auth.has(key)) return [];
    const concept = fieldConcept(key, p.title);
    return concept ? [{ key, concept }] : [];
  });
}

/** Concept → value from a finished run's inputs and outputs (only reusable fields, masked values dropped). */
export function reusableValues(tool: Tool, inputs: Record<string, unknown>, outputs: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { key, concept } of reusableInputs(tool)) {
    const v = inputs[key];
    if ((typeof v === "string" || typeof v === "number") && String(v).trim() && String(v) !== "•••") out[concept] = String(v).trim();
  }
  for (const [key, v] of Object.entries(outputs)) {
    const concept = fieldConcept(key);
    if (concept && v.trim()) out[concept] = v.trim();
  }
  return out;
}

/** Form values for `tool` from concept values. Enum fields only take a value that matches one of their options. */
export function prefillFor(tool: Tool, values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const p = props(tool);
  for (const { key, concept } of reusableInputs(tool)) {
    const v = values[concept];
    if (v === undefined) continue;
    const options = p[key]?.enum;
    if (Array.isArray(options)) {
      const hit = options.map(String).find((o) => o.toLowerCase() === v.toLowerCase());
      if (hit !== undefined) out[key] = hit;
    } else out[key] = v;
  }
  return out;
}

export interface SimilarTool {
  toolId: string;
  title: string;
  /** Labels of details the user already gave that this form also asks for. */
  reuses: string[];
  /** Labels of required details that are still missing. */
  stillNeeded: string[];
}

/** Other forms that ask for the details the user just gave, best first (most reused, then fewest missing). */
export function similarTools(done: Tool, known: Iterable<string>, candidates: Tool[], limit = 3): SimilarTool[] {
  const have = new Set(known);
  const out: (SimilarTool & { score: number })[] = [];
  for (const t of candidates) {
    if (t.id === done.id) continue;
    const required = new Set((t.inputSchema.required ?? []) as string[]);
    const reusable = reusableInputs(t);
    const reuses = [...new Set(reusable.filter((r) => have.has(r.concept)).map((r) => conceptLabel(r.concept)))];
    if (!reuses.length) continue;
    const covered = new Set(reusable.filter((r) => have.has(r.concept)).map((r) => r.key));
    const stillNeeded = Object.entries(props(t))
      .filter(([k, p]) => required.has(k) && !covered.has(k) && p.type !== "boolean")
      .map(([k, p]) => p.title ?? k);
    out.push({ toolId: t.id, title: t.title, reuses, stillNeeded, score: reuses.length * 10 - stillNeeded.length });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score: _s, ...s }) => s);
}

/** Details worth keeping in a person's saved profile (run-specific values like an application ID are not). */
export const PROFILE_CONCEPTS: readonly string[] = [
  "name", "date_of_birth", "gender", "mobile", "email", "address", "pincode",
  "institution", "course", "year_of_study", "student_id", "annual_income", "category", "pass_number",
];

/** The subset of a run's reusable values that may be saved to the user's profile. */
export function profileValues(tool: Tool, inputs: Record<string, unknown>, outputs: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(Object.entries(reusableValues(tool, inputs, outputs)).filter(([c]) => PROFILE_CONCEPTS.includes(c)));
}
