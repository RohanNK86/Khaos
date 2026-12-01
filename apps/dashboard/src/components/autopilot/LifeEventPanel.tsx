"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { conceptLabel, type Cascade, type Run } from "@mcpify/contracts";
import type { CascadeRunDetail } from "../../lib/autopilot";

type StepState = "waiting" | "running" | "seal" | "input" | "done" | "failed" | "cancelled";

const LOOK: Record<StepState, { bg: string; word: string }> = {
  waiting: { bg: "bg-neutral-200", word: "Waiting" },
  running: { bg: "bg-sky-300", word: "Filling and checking" },
  seal: { bg: "bg-orange", word: "Waiting for your seal" },
  input: { bg: "bg-yellow-200", word: "Needs a detail" },
  done: { bg: "bg-green-300", word: "Done" },
  failed: { bg: "bg-red-400", word: "Stopped safely" },
  cancelled: { bg: "bg-neutral-300", word: "Cancelled" },
};

const ENDED = new Set(["succeeded", "failed", "cancelled"]);

interface SpeechLike { lang: string; interimResults: boolean; onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null; onend: (() => void) | null; start(): void }
type SpeechCtor = new () => SpeechLike;

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const j = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}

/** One sentence → several forms in order, each a run that still waits for the person's seal. */
export function LifeEventPanel({ details, personaName, liveUrl, onActive }: { details: Record<string, string>; personaName?: string; liveUrl: string; onActive: (on: boolean) => void }) {
  const [text, setText] = useState("");
  const [dryRun, setDryRun] = useState(false);
  const [cascade, setCascade] = useState<Cascade | null>(null);
  const [run, setRun] = useState<CascadeRunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speech, setSpeech] = useState<SpeechCtor | null>(null);
  const runId = run?.id;
  const ended = run ? ENDED.has(run.status) : true;
  const activeRef = useRef(onActive);
  activeRef.current = onActive;

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
    setSpeech(() => w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null);
  }, []);

  useEffect(() => {
    activeRef.current(!ended);
    if (!runId || ended) return;
    const timer = setInterval(() => {
      void fetch(`/api/autopilot/cascade/${runId}`, { cache: "no-store" }).then((r) => r.json()).then((j: CascadeRunDetail & { error?: string }) => { if (!j.error) setRun(j); });
    }, 1000);
    return () => clearInterval(timer);
  }, [runId, ended]);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const r = await postJson<{ matched: boolean; cascade?: Cascade; cascadeRunId?: string }>("/api/autopilot/cascade", { text, details, dryRun });
      if (!r.matched || !r.cascade || !r.cascadeRunId) { setError("No life event matched. Try “I passed my Class 12”."); return; }
      setCascade(r.cascade);
      setRun(await (await fetch(`/api/autopilot/cascade/${r.cascadeRunId}`, { cache: "no-store" })).json() as CascadeRunDetail);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function listen() {
    if (!speech) return;
    const rec = new speech();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (e) => setText(e.results[0]?.[0].transcript ?? "");
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  const stepState = (i: number): StepState => {
    if (!run) return "waiting";
    if (i < run.current) return "done";
    if (i > run.current) return run.status === "succeeded" ? "done" : "waiting";
    switch (run.status) {
      case "succeeded": return "done";
      case "awaiting_seal": return "seal";
      case "awaiting_input": return "input";
      case "failed": return "failed";
      case "cancelled": return "cancelled";
      default: return "running";
    }
  };

  return (
    <section className="card flex flex-col gap-4">
      <h2 className="text-2xl">Life event</h2>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void start(); }}>
        <label htmlFor="life-event" className="text-sm font-bold uppercase tracking-wide">What happened{personaName ? ` to ${personaName}` : ""}?</label>
        <div className="flex gap-2">
          <input id="life-event" className="input flex-1 text-2xl" placeholder="I passed my Class 12" value={text} onChange={(e) => setText(e.target.value)} />
          {speech && (
            <button type="button" className={`btn text-xl ${listening ? "btn-primary" : ""}`} onClick={listen} aria-label="Speak" title="Speak (uses the browser's speech recognition)">
              {listening ? "Listening…" : "Mic"}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="btn btn-primary px-6 text-xl" disabled={busy || !text.trim() || (run !== null && !ended)}>{busy ? "Starting…" : "Go"}</button>
          <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} /> Dry run (fill and check, send nothing)</label>
        </div>
        {error && <p className="font-bold text-red-700" role="alert">{error}</p>}
      </form>

      {cascade && (
        <ol className="grid gap-3 md:grid-cols-3">
          {cascade.steps.map((s, i) => {
            const state = stepState(i);
            const r: Run | undefined = run?.runs[i];
            return (
              <li key={s.toolName} className={`border-[3px] border-ink p-3 transition-colors duration-500 ${LOOK[state].bg}`}>
                <div className="text-xs font-bold uppercase tracking-wide">Step {i + 1} · {LOOK[state].word}</div>
                <div className="mt-1 font-display text-lg leading-tight">{s.toolName.split("__")[1]?.replaceAll("_", " ")}</div>
                <div className="text-sm">{s.why}</div>
                {state === "seal" && r && <Link href={`/seal/${r.id}`} target="_blank" className="btn mt-2 bg-white no-underline">Open the seal page</Link>}
                {state === "done" && r?.receiptId && <Link href={`/receipts/${r.receiptId}`} className="mt-2 block text-sm font-bold underline">Receipt ✓</Link>}
                {state === "done" && r?.status === "dry_run_complete" && <div className="mt-2 text-sm font-bold">Filled and checked; nothing sent ✓</div>}
                {r && <Link href={`/runs/${r.id}`} target="_blank" className="mt-1 block text-xs underline">run details</Link>}
              </li>
            );
          })}
        </ol>
      )}

      {run?.status === "awaiting_input" && <NeedsInput run={run} onUpdate={setRun} />}

      <div className="border-[3px] border-ink">
        <div className="flex items-center justify-between bg-ink px-3 py-1 text-sm font-bold text-cream">
          <span>Live run view (check → do → verify)</span>
          <a href={liveUrl} target="_blank" rel="noreferrer" className="text-cream underline">open ↗</a>
        </div>
        <iframe title="MCPify live run view" src={liveUrl} className="h-[340px] w-full bg-white" />
      </div>
    </section>
  );
}

/** What the cascade is waiting for: details for the next form, or a value for the current run (password, OTP). */
function NeedsInput({ run, onUpdate }: { run: CascadeRunDetail; onUpdate: (r: CascadeRunDetail) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const current = run.runs.at(-1);
  const need = current?.status === "awaiting_user_input" && current.need?.kind === "user_input" ? current.need : undefined;
  const keys = run.missing ?? [];

  async function send() {
    setMsg(null);
    try {
      if (keys.length) onUpdate(await postJson<CascadeRunDetail>(`/api/autopilot/cascade/${run.id}`, { details: values }));
      else if (need && current) {
        await postJson(`/api/autopilot/run/${current.id}`, { value: values[need.param] ?? "" });
        setValues({});
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  if (!keys.length && !need) return null;
  return (
    <form className="flex flex-col gap-2 border-[3px] border-ink bg-yellow-100 p-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <p className="font-bold">{keys.length ? "The next form needs a few details (typed by the person, never guessed):" : need?.prompt}</p>
      {(keys.length ? keys : need ? [need.param] : []).map((k) => (
        <label key={k} className="flex flex-col text-sm font-bold">
          {keys.length ? conceptLabel(k) : need?.param}
          <input className="input font-normal" type={need?.sensitive ? "password" : "text"} autoComplete="off" value={values[k] ?? ""} onChange={(e) => setValues({ ...values, [k]: e.target.value })} required />
        </label>
      ))}
      <button type="submit" className="btn btn-primary self-start">Continue</button>
      {msg && <p className="font-bold text-red-700">{msg}</p>}
    </form>
  );
}
