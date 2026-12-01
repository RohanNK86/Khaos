"use client";
import { startRegistration } from "@simplewebauthn/browser";
import { useState } from "react";
import type { SealStatus } from "../lib/autopilot";

/** Register a passkey (Touch ID, Windows Hello, a phone) as this person's Human Seal. */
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
      setStatus(await (await fetch("/api/seal/status", { cache: "no-store" })).json() as SealStatus);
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
          An assistant can fill your forms. It can never submit them: every submission waits for your fingerprint or face on this device.
          Your fingerprint never leaves the device; MCPify only keeps a public key.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <button type="button" className="btn btn-primary px-6 py-4 text-2xl" disabled={busy} onClick={() => void register()}>
            {busy ? "Follow your device's prompt…" : "Set up with fingerprint or face"}
          </button>
          <span className="badge bg-white text-base" aria-live="polite">{status.registered} passkey{status.registered === 1 ? "" : "s"} registered</span>
        </div>
        {msg && <p className={`mt-4 border-[3px] border-ink p-3 text-lg font-bold ${msg.ok ? "bg-green-200" : "bg-red-200"}`} role="status">{msg.ok ? "✓ " : ""}{msg.text}</p>}
        <ul className="mt-6 list-disc space-y-1 pl-6 text-base">
          <li>Seal is {status.enabled ? <b>on</b> : <b>off (HUMAN_SEAL=0): approvals are not gated</b>}.</li>
          {status.fallback === "code" && <li>Fallback code is on for laptops without a fingerprint reader. It is labelled as a fallback, not a passkey.</li>}
        </ul>
      </section>
    </div>
  );
}
