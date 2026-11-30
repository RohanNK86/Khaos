/**
 * Entitlement Radar (AUTOPILOT-SPRINT A2): which forms a person qualifies for, ranked by rupees.
 * Pure and deterministic, no Node-only APIs: the extension runs it on the person's own device.
 */
import { conceptLabel, prefillFor, type ApplicationWindow, type Benefit, type EligibilityRule, type Tool } from "@mcpify/contracts";
import { ageOn, inr, parseAmount } from "./format.js";

export type Verdict = "eligible" | "almost" | "ineligible" | "unknown";

export interface RadarItem {
  toolId: string;
  toolName: string;
  title: string;
  verdict: Verdict;
  /** One plain sentence per rule. */
  reasons: string[];
  /** Labels of details needed to decide. */
  missing: string[];
  /** For "almost": how far off, e.g. "₹20,000 over the income limit". */
  gap?: string;
  /** Annualised: month×12, semester×2, year×1, once×1. */
  benefitInr?: number;
  benefitLabel?: string;
  demoData?: boolean;
  window?: { opens: string; closes: string; daysLeft?: number; open: boolean };
  /** Form values from the person's details (empty for listing-only schemes). */
  prefill: Record<string, string>;
  /** A scheme with no MCPify tool yet (fixtures/schemes.json): offer "Request this tool". */
  listingOnly?: boolean;
  siteUrl?: string;
}

export interface RadarResult {
  items: RadarItem[];
  unclaimedInr: number;
  almostInr: number;
  asOf: string;
}

/** A listing-only scheme (fixtures/schemes.json): a Tool's entitlement fields without steps. */
export interface SchemeListing {
  id: string;
  name: string;
  title: string;
  siteUrl?: string;
  eligibility?: EligibilityRule[];
  benefit?: Benefit;
  window?: ApplicationWindow;
}

type Source = Tool | (SchemeListing & { listingOnly: true });

const PER_YEAR: Record<Benefit["per"], number> = { once: 1, month: 12, semester: 2, year: 1 };
const NEAR = 0.2;
const DAY_MS = 86_400_000;

export const annualBenefit = (b: Benefit) => b.amountInr * PER_YEAR[b.per];

/** Radar over full tools and (optionally) listing-only schemes. */
export function radar(details: Record<string, string>, tools: Tool[], today = new Date(), schemes: SchemeListing[] = []): RadarResult {
  const sources: Source[] = [...tools, ...schemes.map((s) => ({ ...s, listingOnly: true as const }))];
  const items = sources.flatMap((s) => {
    const item = assess(s, details, today);
    return item ? [item] : [];
  });
  items.sort(byRank);
  const sum = (v: Verdict) => items.filter((i) => i.verdict === v).reduce((n, i) => n + (i.benefitInr ?? 0), 0);
  return { items, unclaimedInr: sum("eligible"), almostInr: sum("almost"), asOf: today.toISOString() };
}

function assess(s: Source, details: Record<string, string>, today: Date): RadarItem | undefined {
  const rules = s.eligibility ?? [];
  if (!rules.length && !s.benefit) return undefined; // status checks and payments are not entitlements
  const checks = rules.map((r) => checkRule(r, details, today));
  const fails = checks.filter((c) => c.state === "fail");
  const missing = checks.filter((c) => c.state === "missing");
  const verdict = decide(fails, missing);
  const listingOnly = "listingOnly" in s;
  return {
    toolId: s.id,
    toolName: s.name,
    title: s.title,
    verdict,
    reasons: checks.map((c) => c.reason),
    missing: [...new Set(missing.map((c) => c.missingLabel!))],
    gap: verdict !== "almost" ? undefined : fails[0]?.gap ?? `Tell us your ${missing[0]!.missingLabel!.toLowerCase()} to confirm`,
    benefitInr: s.benefit ? annualBenefit(s.benefit) : undefined,
    benefitLabel: s.benefit?.label,
    demoData: s.benefit ? s.benefit.demoData : undefined,
    window: s.window ? windowState(s.window, today) : undefined,
    prefill: listingOnly ? {} : prefillFor(s as Tool, details),
    ...(listingOnly ? { listingOnly: true, siteUrl: (s as SchemeListing).siteUrl } : {}),
  };
}

function decide(fails: Check[], missing: Check[]): Verdict {
  if (!fails.length && !missing.length) return "eligible";
  if (!fails.length) return missing.length === 1 ? "almost" : "unknown";
  if (fails.length === 1 && !missing.length && fails[0]!.near) return "almost";
  return "ineligible";
}

interface Check {
  state: "pass" | "fail" | "missing";
  reason: string;
  missingLabel?: string;
  /** A numeric failure within 20 % of the limit. */
  near?: boolean;
  gap?: string;
}

const isMoney = (concept: string) => /income|amount|fee|salary/.test(concept);
const shortName = (label: string) => label.toLowerCase().split(" ").at(-1) ?? label.toLowerCase();

function checkRule(r: EligibilityRule, details: Record<string, string>, today: Date): Check {
  const concept = r.op === "age_between" ? "date_of_birth" : r.concept;
  const label = conceptLabel(concept);
  const raw = details[concept]?.trim();
  if (!raw) return { state: "missing", reason: `${label} not known yet (${r.label})`, missingLabel: label };

  switch (r.op) {
    case "lte":
    case "gte": {
      const v = parseAmount(raw);
      if (Number.isNaN(v)) return { state: "missing", reason: `${label} "${raw}" is not a number (${r.label})`, missingLabel: label };
      const fmt = (n: number) => (isMoney(concept) ? inr(n) : n.toLocaleString("en-IN"));
      const ok = r.op === "lte" ? v <= r.value : v >= r.value;
      if (ok) return { state: "pass", reason: `${label} ${fmt(v)} is ${r.op === "lte" ? "within the" : "above the"} ${fmt(r.value)} ${r.op === "lte" ? "limit" : "minimum"}` };
      const diff = Math.abs(v - r.value);
      return {
        state: "fail",
        reason: `${label} ${fmt(v)} is ${r.op === "lte" ? "over the" : "under the"} ${fmt(r.value)} ${r.op === "lte" ? "limit" : "minimum"}`,
        near: diff <= Math.abs(r.value) * NEAR,
        gap: `${fmt(diff)} ${r.op === "lte" ? "over" : "under"} the ${shortName(label)} ${r.op === "lte" ? "limit" : "minimum"}`,
      };
    }
    case "in": {
      const hit = r.values.find((x) => x.toLowerCase() === raw.toLowerCase());
      return hit
        ? { state: "pass", reason: `${label} ${hit} is eligible (${r.label})` }
        : { state: "fail", reason: `${label} ${raw} is not one of ${r.values.join(", ")}` };
    }
    case "eq":
      return raw.toLowerCase() === r.value.toLowerCase()
        ? { state: "pass", reason: `${label} is ${r.value} (${r.label})` }
        : { state: "fail", reason: `${label} ${raw} is not ${r.value}` };
    case "age_between": {
      const age = ageOn(raw, today);
      if (Number.isNaN(age)) return { state: "missing", reason: `Date of birth "${raw}" is not a valid date (${r.label})`, missingLabel: label };
      if (age >= r.min && age <= r.max) return { state: "pass", reason: `Age ${age} is within ${r.min} to ${r.max}` };
      const over = age > r.max;
      const diff = over ? age - r.max : r.min - age;
      return {
        state: "fail",
        reason: `Age ${age} is outside ${r.min} to ${r.max}`,
        near: diff <= (over ? r.max : r.min) * NEAR,
        gap: `${diff} year${diff === 1 ? "" : "s"} ${over ? "over the age limit" : "under the minimum age"}`,
      };
    }
  }
}

function windowState(w: ApplicationWindow, today: Date): NonNullable<RadarItem["window"]> {
  const opens = Date.parse(w.opens);
  const closesEnd = Date.parse(w.closes) + DAY_MS - 1;
  const now = today.getTime();
  const open = now >= opens && now <= closesEnd;
  return { opens: w.opens, closes: w.closes, open, ...(open ? { daysLeft: Math.ceil((closesEnd - now) / DAY_MS) } : {}) };
}

const RANK: Record<Verdict, number> = { eligible: 0, almost: 1, unknown: 2, ineligible: 3 };
function byRank(a: RadarItem, b: RadarItem): number {
  return RANK[a.verdict] - RANK[b.verdict] || (b.benefitInr ?? 0) - (a.benefitInr ?? 0) || a.title.localeCompare(b.title);
}
