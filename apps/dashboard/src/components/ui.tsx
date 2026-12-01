import type { ReactNode } from "react";
import type { RiskClass } from "@mcpify/contracts";
import { humanize, riskClass, statusClass } from "../lib/format";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex animate-panel-in flex-wrap items-end justify-between gap-4 border-b border-ink pb-5">
      <div className="min-w-0">
        <h1 className="text-[clamp(2.4rem,4.5vw,3.6rem)]">{title}</h1>
        {subtitle && <div className="mt-2 max-w-[70ch] text-base text-neutral-700">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {title && <h2 className="-mx-5 -mt-[1.1rem] mb-4 border-b border-hair px-5 py-2.5 text-lg tracking-[0.04em]">{title}</h2>}
      {children}
    </section>
  );
}

export function RiskBadge({ risk }: { risk: RiskClass }) {
  return <span className={`badge ${riskClass(risk)}`}>{risk}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${statusClass(status)}`}>{humanize(status)}</span>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="animate-panel-in border border-dashed border-line bg-paper/60 px-6 py-10 text-center">
      <p className="font-display text-xl font-bold uppercase tracking-[0.04em]">{title}</p>
      {children && <div className="mt-2 text-neutral-700">{children}</div>}
    </div>
  );
}

export function JsonBlock({ value, summary = "Raw JSON" }: { value: unknown; summary?: string }) {
  return (
    <details className="mt-3">
      <summary className="cursor-pointer font-display text-sm font-bold uppercase tracking-[0.08em]">{summary}</summary>
      <pre className="code mt-2 max-h-[32rem]">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="animate-panel-in border border-line bg-paper px-4 pb-3 pt-2.5">
      <div className="panel-label">{label}</div>
      <div className="mt-1 font-display text-[2.6rem] font-extrabold leading-none tabular-nums">{value}</div>
    </div>
  );
}

export function KeyValues({ entries }: { entries: [string, ReactNode][] }) {
  if (entries.length === 0) return <p className="text-neutral-600">None</p>;
  return (
    <table className="tbl">
      <tbody>
        {entries.map(([k, v]) => (
          <tr key={k}>
            <td className="panel-label w-1/3 !text-neutral-600">{k}</td>
            <td className="break-all">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ErrorPanel({ message }: { message: string }) {
  return (
    <div className="card border-red-500 bg-red-50">
      <p className="font-display text-xl font-bold uppercase tracking-[0.04em] text-red-700">Something went wrong</p>
      <p className="mt-1 font-mono text-sm">{message}</p>
    </div>
  );
}
