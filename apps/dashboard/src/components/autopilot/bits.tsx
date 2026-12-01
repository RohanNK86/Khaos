"use client";
import { useEffect, useRef, useState } from "react";
import type { PortalHealth } from "@mcpify/contracts";
import { inr } from "../../lib/autopilot";

/** Every demo amount carries this tag. */
export function DemoTag() {
  return <span className="badge bg-yellow-200 align-middle text-[0.7rem]">demo data</span>;
}

/** Counts up from 0 to `value` in 1.2 s (ease-out) whenever the value changes. */
export function RupeeCounter({ value, className = "" }: { value: number; className?: string }) {
  const [shown, setShown] = useState(0);
  const frame = useRef<number | null>(null);
  useEffect(() => {
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1200);
      setShown(value * (1 - (1 - p) ** 3));
      if (p < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => { if (frame.current) cancelAnimationFrame(frame.current); };
  }, [value]);
  return <span className={`tabular-nums ${className}`}>{inr(shown)}</span>;
}

export const WEATHER: Record<PortalHealth["status"], { bg: string; word: string }> = {
  green: { bg: "bg-green-300", word: "Clear" },
  amber: { bg: "bg-orange", word: "Repaired" },
  red: { bg: "bg-red-400", word: "Needs a human" },
  unknown: { bg: "bg-neutral-200", word: "Not checked yet" },
};

/** Polls a JSON URL: every `fastMs` while `fast` is true, else every `slowMs`. */
export function useFeed<T>(url: string, initial: T, fast: boolean, fastMs = 1000, slowMs = 5000) {
  const [data, setData] = useState<T>(initial);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        const json = (await res.json()) as T & { error?: string };
        if (!alive) return;
        if (res.ok) { setData(json); setError(null); } else setError(json.error ?? `HTTP ${res.status}`);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void tick();
    const timer = setInterval(tick, fast ? fastMs : slowMs);
    return () => { alive = false; clearInterval(timer); };
  }, [url, fast, fastMs, slowMs]);
  return { data, error };
}
