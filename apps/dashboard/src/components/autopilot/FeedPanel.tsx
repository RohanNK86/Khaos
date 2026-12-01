"use client";
import Link from "next/link";
import type { PortalHealth } from "@mcpify/contracts";
import type { ChainStatus } from "../../lib/autopilot";
import { formatTime } from "../../lib/format";
import { WEATHER, useFeed } from "./bits";

export interface Feed {
  mock?: boolean;
  attacks: { runId: string; stepId: string; text: string; at: string }[];
  receipts: { id: string; tool: string; issuedAt: string; prevHash?: string; sealed: boolean }[];
  chain: ChainStatus;
  weather: PortalHealth[];
}

export const EMPTY_FEED: Feed = { attacks: [], receipts: [], chain: { valid: true, length: 0 }, weather: [] };

/** Right column of Mission Control: attack log, receipt chain, portal weather. Polls every second while anything runs. */
export function FeedPanel({ active }: { active: boolean }) {
  const { data, error } = useFeed<Feed>("/api/autopilot/feed", EMPTY_FEED, active);
  return (
    <div className="flex flex-col gap-5">
      <section className="card">
        <h2 className="mb-2 text-xl">Attack log</h2>
        {data.attacks.length === 0 ? (
          <p className="text-sm">No instruction-like text seen on any page yet. Try the <Link href="/arena" className="underline">Injection Arena</Link>.</p>
        ) : (
          <ul className="flex max-h-56 flex-col gap-2 overflow-y-auto text-sm">
            {data.attacks.map((a, i) => (
              <li key={`${a.runId}-${i}`} className="border-l-4 border-red-500 bg-red-50 px-2 py-1">
                <span className="break-words">{a.text.replace(/^Instruction-like text on the page was ignored: /, "")}</span>
                <span className="ml-1 whitespace-nowrap font-bold text-green-700">ignored ✓</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xl">Receipt chain</h2>
          <span className={`badge ${data.chain.valid ? "bg-green-300" : "bg-red-400"}`}>{data.chain.valid ? `intact · ${data.chain.length}` : "broken"}</span>
        </div>
        {data.receipts.length === 0 ? (
          <p className="text-sm">No receipts yet: a receipt is issued after a sealed submission.</p>
        ) : (
          <ol className="flex flex-col">
            {data.receipts.map((r, i) => (
              <li key={r.id} className="flex flex-col items-stretch">
                {i > 0 && <span className="mx-auto h-3 w-1 bg-ink" aria-hidden />}
                <Link href={`/receipts/${r.id}`} className={`border-[3px] border-ink px-2 py-1 text-sm no-underline ${data.chain.brokenAt === r.id || data.chain.tampered === r.id ? "bg-red-300" : "bg-white hover:bg-cream"}`}>
                  <b>{r.tool}</b> {r.sealed && <span className="badge bg-green-200">sealed</span>}
                  <div className="font-mono text-xs">prev {r.prevHash ? `${r.prevHash.slice(0, 10)}…` : "(none)"} · {formatTime(r.issuedAt)}</div>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xl">Portal weather</h2>
          <Link href="/weather" className="text-sm underline">board →</Link>
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {data.weather.map((h) => (
            <li key={h.toolId} className={`border-[3px] border-ink p-2 text-sm ${WEATHER[h.status].bg}`} title={h.note}>
              <div className="font-bold leading-tight">{h.toolName.replaceAll("_", " ")}</div>
              <div className="text-xs">{WEATHER[h.status].word}</div>
            </li>
          ))}
        </ul>
      </section>
      {error && <p className="text-sm text-red-700">Feed: {error}</p>}
    </div>
  );
}
