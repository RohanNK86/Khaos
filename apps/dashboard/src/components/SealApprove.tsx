"use client";
import { startAuthentication } from "@simplewebauthn/browser";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ChainStatus, SealOptions, SealStatus } from "../lib/autopilot";
import { TERMINAL_RUN_STATUSES } from "../lib/format";
import { LANGS, label, t, type Lang } from "../lib/i18n";
import type { RunDetail } from "../lib/runs";
import { usePoll } from "./usePoll";

async function post<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}

/** "a1b2c3d4…" → "A1B2 C3D4" */
const sealCode = (digest?: string) => (digest ? `${digest.slice(0, 4)} ${digest.slice(4, 8)}`.toUpperCase() : "—");

/** The Human Seal approval page: the exact preview, the seal code, one passkey button. */
export function SealApprove({ initial, status }: { initial: RunDetail; status: SealStatus }) {
  const { data } = usePoll<RunDetail>(`/api/runs/${initial.run.id}`, initial, (d) => TERMINAL_RUN_STATUSES.has(d.run.status), 1000);
  const { run, tool } = data;
  const [lang, setLang] = useState<Lang>("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sealedOnce, setSealedOnce] = useState(false);
  const [fallback, setFallback] = useState<{ code: string; typed: string } | null>(null);
  const [chain, setChain] = useState<ChainStatus | null>(null);
  const [password, setPassword] = useState("");
  const hasPassword = status.passwordEnabled && status.passwordSet;
  const showPasskey = status.registered > 0 || status.fallback === "code" || !hasPassword;
  const need = run.need?.kind === "confirmation" ? run.need : undefined;
  const intent = tool?.steps.find((s) => s.id === need?.stepId)?.intent;

  useEffect(() => {
    if (run.status !== "succeeded" || !run.receiptId) return;
    void fetch("/api/autopilot/feed", { cache: "no-store" }).then((r) => r.json()).then((f: { chain?: ChainStatus }) => setChain(f.chain ?? null)).catch(() => undefined);
  }, [run.status, run.receiptId]);

  async function approve(useFallback = false) {
    setBusy(true);
    setError(null);
    try {
      const { fallbackCode, ...optionsJSON } = await (await fetch(`/api/seal/${run.id}`, { cache: "no-store" })).json() as SealOptions & { error?: string };
      if ((optionsJSON as { error?: string }).error) throw new Error((optionsJSON as { error?: string }).error);
      if (fallbackCode && (useFallback || status.registered === 0)) {
        setFallback({ code: fallbackCode, typed: "" });
        return;
      }
      const assertion = await startAuthentication({ optionsJSON: optionsJSON as unknown as Parameters<typeof startAuthentication>[0]["optionsJSON"] });
      await post(`/api/seal/${run.id}`, assertion);
      setSealedOnce(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function sendFallback() {
    if (!fallback) return;
    setBusy(true);
    setError(null);
    try {
      await post(`/api/seal/${run.id}`, { code: fallback.typed.trim() });
      setFallback(null);
      setSealedOnce(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  /** The seal password, bound to the digest shown on this page (the API refuses it if the preview changed). */
  async function sendPassword() {
    if (!need?.digest) return;
    setBusy(true);
    setError(null);
    try {
      await post(`/api/seal/${run.id}/password`, { password, digest: need.digest });
      setPassword("");
      setSealedOnce(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      await post(`/api/autopilot/run/${run.id}`, { approve: false });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <span className="badge bg-white">Human Seal</span>
        <div className="flex gap-2" role="group" aria-label="Language">
          {LANGS.map((l) => (
            <button key={l.id} type="button" onClick={() => setLang(l.id)} className={`btn ${lang === l.id ? "btn-primary" : ""}`} aria-pressed={lang === l.id}>
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {need ? (
        <section className="card transition-all">
          <h1 className="text-4xl leading-tight sm:text-5xl">{t("title", lang)}</h1>
          <p className="mt-2 text-xl">{t("intro", lang)}</p>
          <p className="mt-3 text-lg font-bold">{tool?.title}{intent ? <span className="font-normal"> · {intent}</span> : null}</p>

          <dl className="mt-5 divide-y-2 divide-dashed divide-neutral-300 border-[3px] border-ink bg-cream">
            {need.preview.map((p) => (
              <div key={p.label} className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[2fr_3fr]">
                <dt className="text-base font-bold">{label(p.label, lang)}</dt>
                <dd className="break-words text-xl">{p.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-6 flex flex-wrap items-center gap-4 border-[3px] border-ink bg-white px-4 py-3">
            <div>
              <div className="text-sm font-bold uppercase tracking-wide">{t("sealCode", lang)}</div>
              <div className="whitespace-nowrap font-mono text-3xl font-bold tracking-[0.15em] sm:text-4xl">{sealCode(need.digest)}</div>
            </div>
            <p className="max-w-xs text-base">{t("sealCodeHint", lang)}</p>
          </div>

          {fallback ? (
            <div className="mt-6 border-[3px] border-dashed border-ink bg-yellow-100 p-4">
              <p className="font-bold">Fallback, not a passkey</p>
              <p className="mt-1">This laptop has no fingerprint or face sign-in. Type this code to approve: <span className="font-mono text-2xl font-bold">{fallback.code}</span></p>
              <div className="mt-3 flex flex-wrap gap-3">
                <input className="input w-40 font-mono text-2xl" inputMode="numeric" autoComplete="off" value={fallback.typed} onChange={(e) => setFallback({ ...fallback, typed: e.target.value })} aria-label="Fallback code" />
                <button type="button" className="btn btn-primary text-lg" disabled={busy || fallback.typed.trim().length !== 6} onClick={() => void sendFallback()}>Approve with the code</button>
              </div>
            </div>
          ) : (
            <div className="mt-6 flex flex-col gap-3">
              {showPasskey && (
                <button type="button" className="btn btn-primary justify-center py-4 text-2xl" disabled={busy} onClick={() => void approve()}>
                  {busy ? "Waiting for your fingerprint or face…" : t("approve", lang)}
                </button>
              )}
              {hasPassword && (
                <form className="flex flex-col gap-2 border-[3px] border-ink bg-white p-3" onSubmit={(e) => { e.preventDefault(); void sendPassword(); }}>
                  <label className="text-base font-bold" htmlFor="seal-password">{showPasskey ? "Or approve with your seal password" : "Approve with your seal password"}</label>
                  <div className="flex flex-wrap gap-3">
                    <input id="seal-password" className="input min-w-0 flex-1 text-xl" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                    <button type="submit" className={`btn ${showPasskey ? "" : "btn-primary"} text-lg`} disabled={busy || !password}>Approve with password</button>
                  </div>
                </form>
              )}
              <button type="button" className="btn btn-danger justify-center" disabled={busy} onClick={() => void cancel()}>{t("cancel", lang)}</button>
              {status.fallback === "code" && status.registered > 0 && (
                <button type="button" className="self-start text-sm underline" disabled={busy} onClick={() => void approve(true)}>No fingerprint reader here? Use the fallback code (not a passkey)</button>
              )}
              {status.registered === 0 && status.fallback === "none" && !hasPassword && (
                <p className="text-base">No fingerprint, face or password is set up yet. <Link href="/seal/setup" className="underline">Set up your Human Seal</Link> first.</p>
              )}
            </div>
          )}
          {error && <p className="mt-4 border-[3px] border-ink bg-red-200 p-3 font-bold" role="alert">{error}</p>}
        </section>
      ) : run.status === "succeeded" ? (
        <section className="card bg-green-200 text-center">
          <div className="text-7xl" aria-hidden>✓</div>
          <h1 className="mt-2 text-4xl">{t("done", lang)}</h1>
          {Object.entries(run.outputs).map(([k, v]) => <p key={k} className="mt-2 text-2xl">{k.replaceAll("_", " ")}: <b>{v}</b></p>)}
          {run.receiptId && (
            <p className="mt-4 text-lg">Receipt <Link className="font-mono underline" href={`/receipts/${run.receiptId}`}>{run.receiptId}</Link></p>
          )}
          {chain && <p className="mt-2 text-lg font-bold">{chain.valid ? "Verified in the receipt chain ✓" : "The receipt chain is broken"}</p>}
        </section>
      ) : run.status === "stopped" ? (
        <section className="card text-center"><h1 className="text-3xl">{t("cancelled", lang)}</h1></section>
      ) : (
        <section className="card text-center">
          {sealedOnce && <div className="text-6xl text-green-700" aria-hidden>✓</div>}
          <h1 className="text-3xl">{sealedOnce ? t("sealed", lang) : "Nothing to approve right now"}</h1>
          <p className="mt-2 text-lg">
            {run.status === "awaiting_user_input" && run.need?.kind === "user_input"
              ? `The form now needs: ${run.need.prompt}. Your assistant will ask you for it. This page stays open for the next approval.`
              : TERMINAL_RUN_STATUSES.has(run.status) ? `This run is ${run.status.replaceAll("_", " ")}.` : "Working… this page updates by itself."}
          </p>
        </section>
      )}
      <p className="mt-4 text-center text-sm"><Link href={`/runs/${run.id}`} className="underline">See every step of this run</Link></p>
    </div>
  );
}
