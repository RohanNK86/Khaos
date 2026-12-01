"use client";
import { useEffect, useState } from "react";
import type { Persona } from "@mcpify/autopilot";
import { createRequest } from "../../app/hub/actions";
import { inr, type RadarItem, type RadarResult } from "../../lib/autopilot";
import { ActionForm } from "../ActionForm";
import { DemoTag, RupeeCounter } from "./bits";

const LANES: { title: string; tone: string; take: (i: RadarItem) => boolean }[] = [
  { title: "Eligible", tone: "bg-green-200", take: (i) => i.verdict === "eligible" },
  { title: "Almost", tone: "bg-orange/60", take: (i) => i.verdict === "almost" || i.verdict === "unknown" },
  { title: "Not eligible", tone: "bg-neutral-200", take: (i) => i.verdict === "ineligible" },
];

/** Entitlement Radar: pick a synthetic persona, see every form they qualify for, ranked by rupees. */
export function RadarPanel({ personas, persona, onPersona }: { personas: Persona[]; persona?: Persona; onPersona: (p: Persona) => void }) {
  const [result, setResult] = useState<RadarResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!persona) return;
    let alive = true;
    setError(null);
    void fetch("/api/autopilot/radar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ details: persona.details }) })
      .then(async (r) => { const j = (await r.json()) as RadarResult & { error?: string }; if (!r.ok) throw new Error(j.error); return j; })
      .then((j) => { if (alive) setResult(j); })
      .catch((e: Error) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [persona]);

  return (
    <section className="card flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-2xl">Entitlement Radar</h2>
        <DemoTag />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Persona">
        {personas.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`btn ${persona?.id === p.id ? "btn-primary" : ""}`}
            onClick={() => onPersona(p)}
            aria-pressed={persona?.id === p.id}
            // Some browser extensions add attributes (for example, fdprocessedid)
            // before React hydrates. These buttons remain client-controlled.
            suppressHydrationWarning
          >
            {p.name}
          </button>
        ))}
      </div>
      {persona && <p className="-mt-2 text-sm text-neutral-700">{persona.summary} · synthetic person</p>}
      {error && <p className="font-bold text-red-700" role="alert">{error}</p>}
      {result && (
        <>
          <div className="border-[3px] border-ink bg-ink px-4 py-3 text-cream">
            <div className="text-sm font-bold uppercase tracking-wide">Unclaimed every year</div>
            <RupeeCounter value={result.unclaimedInr} className="font-display text-5xl" />
            <div className="mt-1 text-sm">+ {inr(result.almostInr)} within reach · demo data</div>
          </div>
          <div className="flex max-h-[58vh] flex-col gap-4 overflow-y-auto pr-1">
            {LANES.map((lane) => {
              const items = result.items.filter(lane.take);
              if (!items.length) return null;
              return (
                <div key={lane.title}>
                  <h3 className="mb-2 text-lg">{lane.title} <span className="font-body text-base font-normal">({items.length})</span></h3>
                  <ul className="flex flex-col gap-2">
                    {items.map((i) => <RadarCard key={i.toolId} item={i} tone={lane.tone} details={persona?.details ?? {}} />)}
                  </ul>
                </div>
              );
            })}
          </div>
          <p className="text-sm font-bold">Worked out from {persona?.name}&apos;s details only; on the extension it runs on the person&apos;s own device.</p>
        </>
      )}
    </section>
  );
}

function RadarCard({ item, tone, details }: { item: RadarItem; tone: string; details: Record<string, string> }) {
  const [fill, setFill] = useState<string | null>(null);

  async function fillAndReview() {
    setFill("Filling (dry run, nothing is sent)…");
    try {
      const r = await fetch("/api/autopilot/fill", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ toolId: item.toolId, details }) });
      const j = (await r.json()) as { runId?: string; missing?: string[]; error?: string };
      if (!r.ok) throw new Error(j.error);
      if (j.missing?.length) setFill(`Still needs: ${j.missing.join(", ")}`);
      else if (j.runId) { setFill(null); window.open(`/runs/${j.runId}`, "_blank"); }
    } catch (e) {
      setFill(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <li className={`border-[3px] border-ink p-3 ${tone}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="font-bold leading-tight">{item.title}</div>
        {item.benefitInr !== undefined && <div className="whitespace-nowrap font-display text-lg">{inr(item.benefitInr)}<span className="font-body text-xs">/yr</span></div>}
      </div>
      {item.gap && <p className="mt-1 font-bold">{item.gap}</p>}
      <ul className="mt-1 list-disc pl-5 text-sm">
        {item.reasons.map((r) => <li key={r}>{r}</li>)}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        {item.window?.open && item.window.daysLeft !== undefined && <span className="badge bg-white">{item.window.daysLeft} days left</span>}
        {item.window && !item.window.open && <span className="badge bg-white">closed</span>}
        {item.demoData && <DemoTag />}
        {item.listingOnly && <span className="badge bg-white">no tool yet</span>}
      </div>
      {item.verdict === "eligible" && !item.listingOnly && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-primary" onClick={() => void fillAndReview()} suppressHydrationWarning>Fill and review</button>
          {fill && <span className="text-sm font-bold">{fill}</span>}
        </div>
      )}
      {item.listingOnly && (
        <div className="mt-2">
          <ActionForm action={createRequest} hidden={{ title: item.title, siteUrl: item.siteUrl ?? "https://example.org", detail: `Radar: people qualify for "${item.title}" but it has no MCPify tool yet.` }} label="Request this tool" />
        </div>
      )}
    </li>
  );
}
