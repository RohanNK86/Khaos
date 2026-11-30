/**
 * Conflicting details in the person's saved history (AUTOPILOT-SPRINT A2): the same detail given differently on
 * different forms. Deterministic, no model.
 */
import { conceptLabel } from "@mcpify/contracts";

export interface Provenanced {
  value: string;
  source: "typed" | "run" | "document";
  sourceRef?: string;
  at: string;
}

export interface Conflict {
  concept: string;
  label: string;
  values: Provenanced[];
  kind: "name_variant" | "different" | "expired";
  message: string;
}

const norm = (v: string) => v.toLowerCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
const tokens = (v: string) => norm(v).split(" ").filter(Boolean);

/** Levenshtein distance (small strings only). */
export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * Two spellings of one person's name: same number of parts, each part matching a different part of the other name
 * exactly or as its initial ("R. Kumar" / "Ravi Kumar", "R. Imran" / "Imran Rao"), with at least one full part shared;
 * or the whole names differ by one letter.
 */
export function isNameVariant(a: string, b: string): boolean {
  const [na, nb] = [norm(a), norm(b)];
  if (na === nb) return false;
  if (editDistance(na.replace(/ /g, ""), nb.replace(/ /g, "")) <= 1) return true;
  const [ta, tb] = [tokens(a), tokens(b)];
  if (ta.length !== tb.length || ta.length < 2) return false;
  const used = new Set<number>();
  let fullShared = 0;
  for (const x of ta) {
    const exact = tb.findIndex((y, j) => !used.has(j) && y === x && x.length > 1);
    const j = exact >= 0 ? exact : tb.findIndex((y, k) => !used.has(k) && (x.length === 1 || y.length === 1) && x[0] === y[0]);
    if (j < 0) return false;
    if (exact >= 0) fullShared++;
    used.add(j);
  }
  return fullShared >= 1;
}

const DOCUMENT_MAX_AGE_DAYS = 365;

/** Conflicts per concept, newest values considered. A document value older than a year is "expired". */
export function conflicts(history: Record<string, Provenanced[]>, today = new Date()): Conflict[] {
  const out: Conflict[] = [];
  for (const [concept, all] of Object.entries(history)) {
    const label = conceptLabel(concept);
    const byValue = new Map<string, Provenanced>();
    for (const p of all) if (p.value.trim()) byValue.set(norm(p.value), p); // newest wins per spelling
    const distinct = [...byValue.values()];
    if (distinct.length >= 2) {
      const [a, b] = distinct.slice(-2) as [Provenanced, Provenanced];
      if (concept === "name" && isNameVariant(a.value, b.value)) {
        out.push({ concept, label, values: [a, b], kind: "name_variant",
          message: `Your name is “${a.value}” on one form and “${b.value}” on another. Portals often reject mismatches. Which one is on your certificates?` });
      } else {
        out.push({ concept, label, values: [a, b], kind: "different",
          message: `Your ${label.toLowerCase()} is “${a.value}” on one form and “${b.value}” on another. Which one is correct now?` });
      }
      continue;
    }
    const doc = all.at(-1);
    if (doc?.source === "document" && (today.getTime() - Date.parse(doc.at)) / 86_400_000 > DOCUMENT_MAX_AGE_DAYS) {
      out.push({ concept, label, values: [doc], kind: "expired",
        message: `Your ${label.toLowerCase()} “${doc.value}” comes from a document older than a year. Is it still correct?` });
    }
  }
  return out;
}
