/**
 * Portal Watchdog helpers (AUTOPILOT-SPRINT A10): fake inputs for canary dry runs, plain-language repair notes,
 * and a portal's health from a canary run. Deterministic; no model calls.
 */
import type { PortalHealth, RepairProposal, Run, StepContract, Tool } from "@mcpify/contracts";

interface Prop { type?: string; enum?: unknown[]; pattern?: string; format?: string; minimum?: number; default?: unknown; const?: unknown; title?: string }

const EARLY = "2026-12-01";
const LATE = "2027-01-01";
const DOB = "2000-01-01";

/**
 * Obviously fake values for every required input: enums take the first option, dates a fixed date, numbers their
 * minimum, patterns their simplest match (zeros and A's), files and other defaults stay as the schema says.
 * `overrides` (known-good demo values, e.g. a demo pass number the portal recognises) win.
 */
export function canaryInputs(tool: Tool, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const props = (tool.inputSchema.properties ?? {}) as Record<string, Prop>;
  const required = new Set((tool.inputSchema.required ?? []) as string[]);
  const out: Record<string, unknown> = {};
  for (const [key, p] of Object.entries(props)) {
    if (key in overrides) out[key] = overrides[key];
    else if (p.const !== undefined) out[key] = p.const;
    else if (p.default !== undefined) out[key] = p.default;
    else if (required.has(key)) out[key] = fakeValue(key, p);
  }
  return out;
}

function fakeValue(key: string, p: Prop): unknown {
  if (Array.isArray(p.enum) && p.enum.length) return p.enum[0];
  if (p.type === "boolean") return true;
  if (p.type === "integer" || p.type === "number") return p.minimum ?? 0;
  if (p.format === "date" || /date|dob|birth/.test(key)) {
    if (/birth|dob/.test(key)) return DOB;
    return /(^|_)(to|end|till|until|expiry|valid_to)(_|$)/.test(key) ? LATE : EARLY;
  }
  if (p.format === "email" || /e-?mail/.test(key)) return "canary@example.invalid";
  if (p.pattern) return sampleFromPattern(p.pattern) ?? "CANARY";
  return /name/.test(key) ? "Canary Test" : "Canary";
}

/**
 * The simplest string a simple pattern accepts (anchors, literals, \d, \w, [classes], {n} / {n,m}); undefined when
 * the pattern uses anything else. Digits become 0 (or the class's first digit) so the value never looks real.
 */
export function sampleFromPattern(pattern: string): string | undefined {
  let src = pattern.replace(/^\^/, "").replace(/\$$/, "");
  let out = "";
  while (src) {
    let atom: string | undefined;
    let m: RegExpExecArray | null;
    if ((m = /^\\d/.exec(src))) atom = "0";
    else if ((m = /^\\w/.exec(src))) atom = "a";
    else if ((m = /^\\(.)/.exec(src))) atom = m[1];
    else if ((m = /^\[([^\]]+)\]/.exec(src))) atom = m[1]!.replace(/^\^.*/, "") ? m[1]![0] : undefined;
    else if ((m = /^[A-Za-z0-9 _\-.:@/]/.exec(src))) atom = m[0];
    if (!m || atom === undefined) return undefined;
    src = src.slice(m[0].length);
    const q = /^\{(\d+)(?:,(\d*))?\}|^[+]/.exec(src);
    const times = q ? (q[0] === "+" ? 1 : Number(q[1])) : 1;
    if (q) src = src.slice(q[0].length);
    out += atom.repeat(times);
  }
  return out;
}

/** "enter_annual_income" (fill) → "annual income box". */
function thing(step: StepContract): string {
  const words = step.id.replace(/^(enter|fill|select|choose|tick|check|click|press|open|continue_to|go_to|upload|read)_/, "").replaceAll("_", " ");
  const kind: Record<string, string> = { fill: "box", select: "list", check: "tick box", click: "button", upload: "upload field" };
  return `${words} ${kind[step.action.type] ?? "step"}`.trim();
}

const FOUND_BY: Record<string, string> = {
  label: "by its label", text: "by its text", role: "by its role and name", id: "by its new id", name: "by its new name",
  testid: "by its MCPify tag", css: "by its position on the page", near: "by the text next to it", xpath: "by its position on the page",
};

const HOW_ORDER = ["label", "role", "text", "near", "id", "name", "css", "xpath", "testid"];

const short = (v: string) => v.replace(/^ctl00[_$]ContentPlaceHolder1[_$]/, "");

/** One plain sentence about a repair, from the proposal's evidence (no model). */
export function explainRepair(p: RepairProposal): string {
  const step = p.proposedStep;
  const what = `The ${thing(step)}`;
  if (p.status === "needs_rerecord") {
    return `${what} no longer fits the page (a new required field or a split page). Nothing was sent; a person needs to record this form again.`;
  }
  const aliases = step.action.type === "select" ? step.action.optionAliases : undefined;
  if (aliases && Object.keys(aliases).length) {
    const [old, now] = Object.entries(aliases)[0]!;
    const more = Object.keys(aliases).length > 1 ? ` and ${Object.keys(aliases).length - 1} more` : "";
    return `${what} has renamed options (${old} → ${now}${more}); MCPify maps the old values to the new ones.`;
  }
  const ids = step.locators.filter((l) => l.kind === "id").map((l) => (l as { value: string }).value);
  const renamed = ids.length >= 2 && ids[0] !== ids.at(-1) ? ` (id ${short(ids.at(-1)!)} → ${short(ids[0]!)})` : "";
  // the most telling locator kind (testid is MCPify's own owner-mode tag, not how a legacy page was matched)
  const kind = HOW_ORDER.find((k) => step.locators.some((l) => l.kind === k));
  const how = FOUND_BY[kind ?? ""] ?? "again";
  const verb = renamed ? "was renamed" : "moved or changed";
  const tail = p.status === "pending" ? " The fix waits for the owner's approval." : "";
  return `${what} ${verb}${renamed}; MCPify found it again ${how}.${tail}`;
}

const secs = (run: Run) => (run.endedAt ? ` in ${((Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 1000).toFixed(1)} s` : "");

/** A portal's health from one canary dry run (and the repair it triggered, if any). */
export function healthFromRun(run: Run, proposal?: RepairProposal, tool?: Tool): Pick<PortalHealth, "status" | "note"> {
  const intent = (id?: string) => tool?.steps.find((s) => s.id === id)?.intent ?? id ?? "a step";
  if (proposal && (proposal.status === "needs_rerecord" || proposal.status === "pending" || proposal.status === "rejected")) {
    return { status: "red", note: `${explainRepair(proposal)} Needs a human.` };
  }
  switch (run.status) {
    case "dry_run_complete":
    case "succeeded": {
      const steps = run.trace.filter((t) => t.status === "passed").length;
      if (proposal && (proposal.status === "auto_applied" || proposal.status === "approved")) {
        return { status: "amber", note: `${explainRepair(proposal)} Repaired automatically; the check passed${secs(run)}.` };
      }
      return { status: "green", note: `All ${steps} steps passed${secs(run)}; nothing was sent.` };
    }
    case "awaiting_user_input":
    case "stopped": {
      const steps = run.trace.filter((t) => t.status === "passed").length;
      const at = run.need?.stepId ?? run.trace.find((t) => t.status === "skipped")?.stepId;
      return { status: "green", note: `${steps} steps passed up to "${intent(at)}", which only a person can do; nothing was sent.` };
    }
    case "repair_pending":
      return { status: "red", note: `Stopped at "${intent(run.failedStepId)}"; a fix waits for the owner's approval. Nothing was sent.` };
    default: {
      const err = run.trace.find((t) => t.status === "failed")?.error;
      return { status: "red", note: `Stopped safely at "${intent(run.failedStepId)}"${err ? `: ${err.split(" | ")[0]}` : ""}. Needs a human; nothing was sent.` };
    }
  }
}
