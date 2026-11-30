/** Validation for the autopilot fixtures (fixtures/schemes.json, fixtures/personas.json). Callers read the files. */
import { BenefitSchema, EligibilityRuleSchema, WindowSchema } from "@mcpify/contracts";
import type { Provenanced } from "./conflicts.js";
import type { SchemeListing } from "./radar.js";

export interface Persona {
  id: string;
  name: string;
  summary: string;
  /** concept → value (§18 concepts). */
  details: Record<string, string>;
  /** Saved-detail history with provenance (vault v2 shape). */
  history?: Record<string, Provenanced[]>;
}

const obj = (v: unknown, what: string): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`${what} must be an object`);
  return v as Record<string, unknown>;
};
const str = (v: unknown, what: string): string => {
  if (typeof v !== "string" || !v) throw new Error(`${what} must be a non-empty string`);
  return v;
};
const strings = (v: unknown, what: string): Record<string, string> =>
  Object.fromEntries(Object.entries(obj(v, what)).map(([k, x]) => [k, str(x, `${what}.${k}`)]));

/** `{ schemes: SchemeListing[] }` → listings (eligibility, benefit and window checked with the contract schemas). */
export function parseSchemes(json: unknown): SchemeListing[] {
  const list = obj(json, "schemes file").schemes;
  if (!Array.isArray(list)) throw new Error("schemes file needs a schemes array");
  return list.map((raw, i) => {
    const s = obj(raw, `schemes[${i}]`);
    return {
      id: str(s.id, `schemes[${i}].id`),
      name: str(s.name, `schemes[${i}].name`),
      title: str(s.title, `schemes[${i}].title`),
      ...(s.siteUrl ? { siteUrl: str(s.siteUrl, `schemes[${i}].siteUrl`) } : {}),
      ...(s.eligibility ? { eligibility: EligibilityRuleSchema.array().parse(s.eligibility) } : {}),
      ...(s.benefit ? { benefit: BenefitSchema.parse(s.benefit) } : {}),
      ...(s.window ? { window: WindowSchema.parse(s.window) } : {}),
    };
  });
}

/** `{ personas: { id: { name, summary, details, history? } } }` → personas in file order. */
export function parsePersonas(json: unknown): Persona[] {
  const all = obj(obj(json, "personas file").personas, "personas");
  return Object.entries(all).map(([id, raw]) => {
    const p = obj(raw, `personas.${id}`);
    const history = p.history
      ? Object.fromEntries(Object.entries(obj(p.history, `personas.${id}.history`)).map(([c, list]) => {
          if (!Array.isArray(list)) throw new Error(`personas.${id}.history.${c} must be an array`);
          return [c, list.map((x, i) => {
            const e = obj(x, `personas.${id}.history.${c}[${i}]`);
            const source = e.source;
            if (source !== "typed" && source !== "run" && source !== "document") throw new Error(`personas.${id}.history.${c}[${i}].source is invalid`);
            return { value: str(e.value, "value"), source, at: str(e.at, "at"), ...(e.sourceRef ? { sourceRef: str(e.sourceRef, "sourceRef") } : {}) } satisfies Provenanced;
          })];
        }))
      : undefined;
    return { id, name: str(p.name, `personas.${id}.name`), summary: str(p.summary, `personas.${id}.summary`), details: strings(p.details, `personas.${id}.details`), ...(history ? { history } : {}) };
  });
}
