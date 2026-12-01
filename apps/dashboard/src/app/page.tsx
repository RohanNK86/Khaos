import Link from "next/link";
import { Stat } from "../components/ui";
import { humanize } from "../lib/format";
import { requestSource } from "../lib/server";

const STEPS = [
  ["/record", "Record", "Show MCPify the task once in a real browser."],
  ["/tools", "Approve", "Review each step contract, then approve the tool."],
  ["/runs", "Watch", "Live runs, pauses for confirmation, receipts."],
] as const;

/** Bar colour per run status: orange for anything waiting on a human, ink for done, red tint for failed. */
function barTone(status: string): string {
  if (status === "succeeded" || status === "dry_run_complete") return "bg-ink";
  if (status === "failed") return "bg-red-400";
  if (status.startsWith("awaiting") || status === "running") return "bg-orange";
  return "bg-line";
}

export default async function Home() {
  const { client } = await requestSource();
  const [sites, tools, runs, pending] = await Promise.all([
    client.listSites(),
    client.listTools(),
    client.listRuns({ limit: 50 }),
    client.listRepairs("pending"),
  ]);
  const approved = tools.filter((t) => t.status === "approved").length;
  const byStatus = [...runs.reduce((m, r) => m.set(r.status, (m.get(r.status) ?? 0) + 1), new Map<string, number>())].sort(
    (a, b) => b[1] - a[1],
  );
  const most = Math.max(1, ...byStatus.map(([, n]) => n));
  return (
    <div className="space-y-6">
      <div className="animate-panel-in border-b border-ink pb-6">
        <h1 className="text-[clamp(2.3rem,4.8vw,4rem)]">
          Your site, <span className="text-orange">agent-ready.</span>
        </h1>
        <p className="mt-3 max-w-[68ch] text-lg text-neutral-700">
          Record a task once, approve the verified tool, and every agent call is checked step by step, paused for the
          human on OTP and submit, and signed with a receipt.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-3 xl:grid-cols-5 [&>*]:border-0 [&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1">
        <Stat label="sites" value={sites.length} />
        <Stat label="approved tools" value={<span className="text-orange">{approved}</span>} />
        <Stat label="draft tools" value={tools.filter((t) => t.status === "draft").length} />
        <Stat label="recent runs" value={runs.length} />
        <Stat label="repairs to review" value={pending.length} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <section className="card">
          <div className="mb-4 flex items-baseline justify-between gap-3 border-b border-hair pb-2.5">
            <h2 className="text-lg tracking-[0.04em]">Recent runs by status</h2>
            <span className="panel-label">last {runs.length}</span>
          </div>
          {byStatus.length === 0 ? (
            <p className="text-neutral-600">No runs yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {byStatus.map(([status, n], i) => (
                <li key={status} className="grid grid-cols-[11.5rem_1fr_2.5rem] max-sm:grid-cols-[8rem_1fr_2rem] items-center gap-3">
                  <span className="panel-label truncate !text-ink">{humanize(status)}</span>
                  <span className="h-2.5 bg-cream">
                    <span
                      className={`block h-full origin-left animate-bar-grow ${barTone(status)}`}
                      style={{ width: `${(n / most) * 100}%`, animationDelay: `${i * 60}ms` }}
                    />
                  </span>
                  <span className="text-right font-display text-lg font-bold tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card flex flex-col p-0">
          <h2 className="border-b border-hair px-5 py-2.5 text-lg tracking-[0.04em]">How it works</h2>
          <ol className="flex flex-1 flex-col">
            {STEPS.map(([href, title, text], i) => (
              <li key={href} className="flex-1 border-b border-hair last:border-0">
                <Link href={href} className="group flex h-full items-center gap-4 px-5 py-3.5 no-underline transition-colors hover:bg-cream">
                  <span className="font-display text-3xl font-extrabold text-line transition-colors group-hover:text-orange">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-xl font-bold uppercase tracking-[0.04em]">{title}</span>
                    <span className="block text-neutral-700">{text}</span>
                  </span>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 flex-none transition-transform group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
