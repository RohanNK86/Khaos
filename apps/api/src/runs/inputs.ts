import type { Tool } from "@mcpify/contracts";

interface Prop { type?: string; enum?: unknown[]; pattern?: string; default?: unknown; const?: unknown; title?: string }

/** Light JSON-Schema checks + coercion for agent-supplied inputs. Returns errors in plain words. */
export function prepareInputs(tool: Tool, raw: Record<string, unknown>): { inputs: Record<string, unknown>; errors: string[] } {
  const props = (tool.inputSchema.properties ?? {}) as Record<string, Prop>;
  const required = (tool.inputSchema.required ?? []) as string[];
  const inputs: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const [k, prop] of Object.entries(props)) {
    let v = raw[k];
    if (v === undefined || v === "") {
      if (prop.default !== undefined) v = prop.default;
      else {
        if (required.includes(k)) errors.push(`${k} (${prop.title ?? k}) is required`);
        continue;
      }
    }
    if ((prop.type === "integer" || prop.type === "number") && typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.replace(/,/g, ""))) v = Number(v.replace(/,/g, ""));
    if (prop.type === "boolean" && typeof v === "string") v = v === "true" || v === "yes";
    if (prop.type === "string" && typeof v === "number") v = String(v);
    if (prop.enum) {
      const hit = matchOption(prop.enum, v);
      if (hit === undefined) errors.push(`${k} must be one of: ${prop.enum.join(", ")}`);
      else v = hit;
    }
    if (prop.pattern && typeof v === "string") {
      const fixed = fitPattern(new RegExp(prop.pattern), v);
      if (fixed === undefined) errors.push(`${k} has the wrong format`);
      else v = fixed;
    }
    if (prop.const !== undefined && v !== prop.const) errors.push(`${k} must be ${JSON.stringify(prop.const)}`);
    inputs[k] = v;
  }
  return { inputs, errors };
}

const words = (s: string) => s.toLowerCase().replace(/\./g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * The option a person meant: an exact (case-insensitive) match, else the ONE option containing every word they said
 * ("Route 12", "railway station" → "Route 12: Railway Station - Demo Government College"). Ambiguous or no match: undefined.
 */
export function matchOption(options: unknown[], given: unknown): unknown {
  const exact = options.find((e) => String(e).toLowerCase() === String(given).toLowerCase());
  if (exact !== undefined) return exact;
  const said = words(String(given));
  if (!said.length) return undefined;
  const hits = options.filter((e) => {
    const have = new Set(words(String(e)));
    return said.every((w) => have.has(w));
  });
  return hits.length === 1 ? hits[0] : undefined;
}

/** Spoken or typed IDs often come with spaces ("BPS 2025 004217"): accept the value, or a spaces→dashes / no-spaces form, if it fits. */
export function fitPattern(re: RegExp, value: string): string | undefined {
  const t = value.trim();
  const tries = [t, t.toUpperCase(), t.replace(/\s+/g, "-").toUpperCase(), t.replace(/\s+/g, ""), t.replace(/\s+/g, "").toUpperCase()];
  return tries.find((x) => re.test(x));
}
