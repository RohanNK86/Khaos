"use client";
import { useEffect, useState } from "react";
import { isError, type RequestEvent, type Summary, type Window } from "../lib/metrics";
import { Card, EmptyState, Stat } from "./ui";

const POLL_MS = 2000;
const fmtMs = (ms: number | null) => (ms === null ? "–" : ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`);
const fmtRate = (r: number | null) => (r === null ? "–" : `${(r * 100).toFixed(1)}%`);
const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const fmtMinute = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function useSummary() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    async function tick() {
      try {
        const res = await fetch("/api/observability", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as Summary;
        if (alive) { setData(json); setError(null); }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    }
    void tick();
    const timer = setInterval(tick, POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  return { data, error };
}

export function ObservabilityLive() {
  const { data, error } = useSummary();
  if (!data) return error ? <EmptyState title="Metrics unavailable">{error}</EmptyState> : <p className="text-neutral-700">Loading live metrics…</p>;
  const m5 = data.last5Min;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="inline-flex items-center gap-2 border border-line bg-paper px-3 py-1 font-display font-bold uppercase tracking-[0.08em]">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${error ? "bg-red-500" : "animate-pulse bg-green-400"}`} aria-hidden />
          {error ? `Live feed error: ${error}` : "Live"}
        </span>
        <span className="text-neutral-700">Updated {fmtTime(data.now)}</span>
        {Object.entries(data.sources).map(([name, s]) => (
          <span key={name} className={`badge ${s === "ok" ? "" : "bg-red-100"}`}>{name}: {s === "ok" ? "reporting" : "unreachable"}</span>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="Requests / min" value={data.lastMinute.requests} />
        <Stat label="Requests · 5 min" value={m5.requests} />
        <Stat label="Failed · 5 min" value={<span className={m5.errors ? "text-red-700" : ""}>{m5.errors}</span>} />
        <Stat label="Error rate · 5 min" value={fmtRate(m5.errorRate)} />
        <Stat label="Avg latency · 5 min" value={fmtMs(m5.avgMs)} />
        <Stat label="P95 latency · 5 min" value={fmtMs(m5.p95Ms)} />
        <Stat label="Active users · 5 min" value={data.activeUsers.last5Min} />
      </div>
      <p className="text-sm text-neutral-700">
        Active users = distinct browsers or portal sessions seen in the last 5 minutes ({data.activeUsers.last1Min} in the last minute).
        Last {data.windowMin} min: {data.total.requests} requests, {data.total.errors} failed ({fmtRate(data.total.errorRate)}).
      </p>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Requests per minute">
          <RequestsChart minutes={data.perMinute} />
        </Card>
        <Card title="Latency per minute (ms)">
          <LatencyChart minutes={data.perMinute} />
        </Card>
      </div>

      <Card title="By service">
        <ServiceTable services={data.services} />
      </Card>

      <Card title="Live request log (latest 50)">
        <RequestLog events={data.recent} />
      </Card>
    </div>
  );
}

const W = 600, H = 180, PAD_L = 36, PAD_B = 22, PAD_T = 10;
const plotW = W - PAD_L - 8, plotH = H - PAD_B - PAD_T;

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= v) ?? v;
}

function Axes({ max, minutes, unit = "" }: { max: number; minutes: { t: number }[]; unit?: string }) {
  const ticks = [0, max / 2, max];
  return (
    <g className="text-[10px]" fill="#5f5f5a">
      {ticks.map((v) => {
        const y = PAD_T + plotH - (v / max) * plotH;
        return (
          <g key={v}>
            <line x1={PAD_L} x2={W - 8} y1={y} y2={y} stroke="#e2e2da" />
            <text x={PAD_L - 4} y={y + 3} textAnchor="end">{Number.isInteger(v) ? v : v.toFixed(1)}{unit}</text>
          </g>
        );
      })}
      {minutes.map((m, i) => (i % 5 === 4 || i === minutes.length - 1 ? (
        <text key={m.t} x={PAD_L + (i + 0.5) * (plotW / minutes.length)} y={H - 6} textAnchor="middle">{fmtMinute(m.t)}</text>
      ) : null))}
    </g>
  );
}

function Tooltip({ text }: { text: string | null }) {
  return <div className="mt-1 min-h-[1.25rem] font-mono text-xs text-neutral-700">{text ?? "Hover a minute for details"}</div>;
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="mb-2 flex gap-4 text-xs">
      {items.map(([label, color]) => (
        <span key={label} className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5" style={{ background: color }} aria-hidden />{label}</span>
      ))}
    </div>
  );
}

type Minute = Window & { t: number };

function RequestsChart({ minutes }: { minutes: Minute[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...minutes.map((m) => m.requests)));
  const slot = plotW / minutes.length;
  const y = (v: number) => (v / max) * plotH;
  const h = hover === null ? null : minutes[hover];
  return (
    <div>
      <Legend items={[["Succeeded", "#444444"], ["Failed (4xx/5xx)", "#c23a2b"]]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Requests per minute, last 30 minutes" onMouseLeave={() => setHover(null)}>
        <Axes max={max} minutes={minutes} />
        {minutes.map((m, i) => {
          const x = PAD_L + i * slot + 2, bw = slot - 4, base = PAD_T + plotH;
          const okH = y(m.requests - m.errors), errH = y(m.errors);
          return (
            <g key={m.t} onMouseEnter={() => setHover(i)}>
              <rect x={PAD_L + i * slot} y={PAD_T} width={slot} height={plotH} fill={hover === i ? "#efefe9" : "transparent"} />
              {okH > 0 && <rect x={x} y={base - okH} width={bw} height={okH} fill="#444444" />}
              {errH > 0 && <rect x={x} y={base - okH - errH} width={bw} height={Math.max(errH - (okH > 0 ? 2 : 0), 1)} fill="#c23a2b" />}
            </g>
          );
        })}
      </svg>
      <Tooltip text={h ? `${fmtMinute(h.t)} · ${h.requests} requests · ${h.errors} failed · error rate ${fmtRate(h.errorRate)}` : null} />
    </div>
  );
}

function LatencyChart({ minutes }: { minutes: Minute[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...minutes.map((m) => m.p95Ms ?? 0)));
  const slot = plotW / minutes.length;
  const pt = (i: number, v: number) => `${PAD_L + (i + 0.5) * slot},${PAD_T + plotH - (v / max) * plotH}`;
  const line = (pick: (m: Minute) => number | null) =>
    minutes.map((m, i) => { const v = pick(m); return v === null ? null : pt(i, v); }).filter((p): p is string => p !== null).join(" ");
  const h = hover === null ? null : minutes[hover];
  return (
    <div>
      <Legend items={[["Average", "#111111"], ["P95", "#e96b3d"]]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Average and P95 latency per minute" onMouseLeave={() => setHover(null)}>
        <Axes max={max} minutes={minutes} />
        {minutes.map((m, i) => (
          <rect key={m.t} x={PAD_L + i * slot} y={PAD_T} width={slot} height={plotH} fill={hover === i ? "#efefe9" : "transparent"} onMouseEnter={() => setHover(i)} />
        ))}
        {(["avgMs", "p95Ms"] as const).map((k) => {
          const color = k === "avgMs" ? "#111111" : "#e96b3d";
          return (
            <g key={k} pointerEvents="none">
              <polyline points={line((m) => m[k])} fill="none" stroke={color} strokeWidth={2} />
              {minutes.map((m, i) => { const v = m[k]; if (v === null) return null; const [cx, cy] = pt(i, v).split(","); return <circle key={m.t} cx={cx} cy={cy} r={3} fill={color} stroke="#fff" strokeWidth={1.5} />; })}
            </g>
          );
        })}
      </svg>
      <Tooltip text={h ? `${fmtMinute(h.t)} · avg ${fmtMs(h.avgMs)} · p95 ${fmtMs(h.p95Ms)} · ${h.requests} requests` : null} />
    </div>
  );
}

function ServiceTable({ services }: { services: Summary["services"] }) {
  if (services.length === 0) return <EmptyState title="No requests yet">Open a portal or a dashboard page and it shows up here.</EmptyState>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead><tr className="border-b border-line">{["Service", "Requests", "Failed", "Error rate", "Avg", "P95", "Last request"].map((c) => <th key={c} className="py-1.5 pr-4">{c}</th>)}</tr></thead>
        <tbody>
          {services.map((s) => (
            <tr key={s.service} className="border-b border-hair">
              <td className="py-1.5 pr-4 font-mono">{s.service}</td>
              <td className="pr-4">{s.requests}</td>
              <td className={`pr-4 ${s.errors ? "text-red-700" : ""}`}>{s.errors}</td>
              <td className="pr-4">{fmtRate(s.errorRate)}</td>
              <td className="pr-4">{fmtMs(s.avgMs)}</td>
              <td className="pr-4">{fmtMs(s.p95Ms)}</td>
              <td>{fmtTime(s.lastSeen)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RequestLog({ events }: { events: RequestEvent[] }) {
  if (events.length === 0) return <EmptyState title="No requests yet" />;
  return (
    <div className="max-h-[28rem] overflow-auto">
      <table className="w-full text-left font-mono text-xs tabular-nums">
        <thead className="sticky top-0 bg-paper"><tr className="border-b border-line">{["Time", "Service", "Method", "Path", "Status", "Latency"].map((c) => <th key={c} className="py-1.5 pr-4">{c}</th>)}</tr></thead>
        <tbody>
          {events.map((e, i) => {
            const failed = isError(e);
            return (
              <tr key={`${e.t}-${i}`} className={`border-b border-hair ${failed ? "bg-red-50 text-red-700" : ""}`}>
                <td className="py-1 pr-4">{fmtTime(e.t)}</td>
                <td className="pr-4">{e.service}</td>
                <td className="pr-4">{e.method}</td>
                <td className="max-w-[28rem] truncate pr-4">{e.path}</td>
                <td className="pr-4">{e.status === null ? "page view" : e.status === 0 ? "network error" : e.status}</td>
                <td>{fmtMs(e.ms)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
