"use client";
import { startRegistration } from "@simplewebauthn/browser";
import { useState } from "react";
import type { SealStatus } from "../lib/autopilot";

const refreshStatus = async () => (await (await fetch("/api/seal/status", { cache: "no-store" })).json()) as SealStatus;

/** Two ways to set up this person's Human Seal: a passkey (Touch ID, Windows Hello, a phone) or a seal password. */
export function SealSetup({ initial }: { initial: SealStatus }) {
  const [status, setStatus] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function register() {
    setBusy(true);
    setMsg(null);
    try {
      const options = await (await fetch("/api/seal/register", { cache: "no-store" })).json() as { error?: string };
      if (options.error) throw new Error(options.error);
      const response = await startRegistration({ optionsJSON: options as unknown as Parameters<typeof startRegistration>[0]["optionsJSON"] });
      const res = await fetch("/api/seal/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(response) });
      const out = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !out.ok) throw new Error(out.error ?? "registration failed");
      setStatus(await refreshStatus());
      setMsg({ ok: true, text: "Your Human Seal is ready. Only you can approve a submission now." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <section className="card">
        <h1 className="text-4xl sm:text-5xl">Set up your Human Seal</h1>
        <p className="mt-3 text-xl">
          An assistant can fill your forms. It can never submit them: every submission waits for you on the seal page.
          Choose one way to approve, or both.
        </p>

        <div className="mt-6 border-[3px] border-ink bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-bold">1. Fingerprint / face</h2>
            <span className="badge bg-white text-base" aria-live="polite">{status.registered} passkey{status.registered === 1 ? "" : "s"} registered</span>
          </div>
          <p className="mt-2 text-base">Touch ID, Windows Hello or your phone. Your fingerprint never leaves the device; MCPify only keeps a public key.</p>
          <button type="button" className="btn btn-primary mt-3 px-6 py-4 text-2xl" disabled={busy} onClick={() => void register()}>
            {busy ? "Follow your device's prompt…" : "Set up with fingerprint or face"}
          </button>
        </div>

        {status.passwordEnabled && <PasswordSetup passwordSet={status.passwordSet} onSaved={async () => setStatus(await refreshStatus())} />}

        {msg && <p className={`mt-4 border-[3px] border-ink p-3 text-lg font-bold ${msg.ok ? "bg-green-200" : "bg-red-200"}`} role="status">{msg.ok ? "✓ " : ""}{msg.text}</p>}
        <ul className="mt-6 list-disc space-y-1 pl-6 text-base">
          <li>Seal is {status.enabled ? <b>on</b> : <b>off (HUMAN_SEAL=0): approvals are not gated</b>}.</li>
          {!status.passwordEnabled && <li>The seal password is turned off (HUMAN_SEAL_PASSWORD=0).</li>}
          {status.fallback === "code" && <li>Fallback code is on for laptops without a fingerprint reader. It is labelled as a fallback, not a passkey.</li>}
        </ul>
      </section>
    </div>
  );
}

/** Set (or change) the seal password: at least 8 characters, typed twice. Only a salted hash is kept by the API. */
function PasswordSetup({ passwordSet, onSaved }: { passwordSet: boolean; onSaved: () => Promise<void> }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const problem = password.length > 0 && password.length < 8 ? "At least 8 characters." : confirm && confirm !== password ? "The two passwords do not match." : null;

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/seal/password", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, ...(passwordSet ? { currentPassword: current } : {}) }),
      });
      const out = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !out.ok) throw new Error(out.error ?? "could not save the password");
      setCurrent(""); setPassword(""); setConfirm("");
      await onSaved();
      setMsg({ ok: true, text: passwordSet ? "Your seal password is changed." : "Your seal password is set. You can approve with it on the seal page." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 border-[3px] border-ink bg-white p-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">2. Password</h2>
        <span className="badge bg-white text-base" aria-live="polite">{passwordSet ? "Password set" : "No password yet"}</span>
      </div>
      <p className="mt-2 text-base">For laptops without a fingerprint reader. Only you should know it: never tell it to an assistant.</p>
      <div className="mt-3 grid gap-3 sm:max-w-sm">
        {passwordSet && (
          <label className="grid gap-1 text-base font-bold">Current password
            <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </label>
        )}
        <label className="grid gap-1 text-base font-bold">{passwordSet ? "New password" : "Password"}
          <input className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <label className="grid gap-1 text-base font-bold">Type it again
          <input className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </label>
      </div>
      {problem && <p className="mt-2 text-base font-bold text-red-700">{problem}</p>}
      <button type="submit" className="btn btn-primary mt-3 px-6 py-3 text-xl" disabled={busy || !!problem || password.length < 8 || confirm !== password || (passwordSet && !current)}>
        {busy ? "Saving…" : passwordSet ? "Change password" : "Set password"}
      </button>
      {msg && <p className={`mt-3 border-[3px] border-ink p-3 text-lg font-bold ${msg.ok ? "bg-green-200" : "bg-red-200"}`} role="status">{msg.ok ? "✓ " : ""}{msg.text}</p>}
    </form>
  );
}
