"use client";
import Link from "next/link";
import { useState } from "react";
import type { PortalHealth } from "@mcpify/contracts";
import { formatTime } from "../../lib/format";
import { WEATHER, useFeed } from "./bits";

/** Portal Weather: one tile per approved tool, from the watchdog's canary dry runs. */
export function WeatherBoard({ initial }: { initial: PortalHealth[] }) {
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const { data } = useFeed<PortalHealth[]>("/api/autopilot/weather", initial, checking, 1000, 5000);

  async function checkNow() {
    setChecking(true);
    setMsg("Running canary dry runs, one portal at a time. Nothing is sent.");
    try {
      const r = await fetch("/api/autopilot/weather", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const j = (await r.json()) as { error?: string };
      setMsg(r.ok ? "Checked just now." : (j.error ?? `HTTP ${r.status}`));
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <button type="button" className="btn btn-primary text-lg" disabled={checking} onClick={() => void checkNow()}>{checking ? "Checking…" : "Check every portal now"}</button>
        {msg && <span className="font-bold" role="status">{msg}</span>}
      </div>
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {data.map((h) => (
          <li key={h.toolId} className={`card transition-colors duration-500 ${WEATHER[h.status].bg}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold uppercase tracking-wide">{h.siteName}</div>
                <h2 className="text-2xl leading-tight">{h.toolName.replaceAll("_", " ")}</h2>
              </div>
              <span className="badge bg-white text-sm">{WEATHER[h.status].word}</span>
            </div>
            <p className="mt-3 text-lg">{h.note ?? "Not checked yet."}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              {h.lastCheckAt && <span>checked {formatTime(h.lastCheckAt)}</span>}
              {h.lastRunId && <Link href={`/runs/${h.lastRunId}`} className="underline">canary run</Link>}
              {h.repairId && <Link href="/repairs" className="font-bold underline">see the repair diff</Link>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
