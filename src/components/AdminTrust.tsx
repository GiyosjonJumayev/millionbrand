"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

async function post(url: string, body: object) {
  const res = await fetch(url, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
}

export function VerificationActions({ id }: { id: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (decision: "approved" | "rejected") => {
    setBusy(true); setErr("");
    try { await post(`/api/admin/verifications/${id}`, { decision, notes }); router.refresh(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="mt-4 space-y-2">
      <label className="sr-only" htmlFor={`vnotes-${id}`}>{t.admin.notesLabel}</label>
      <input id={`vnotes-${id}`} className="input" placeholder={t.admin.notes} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex gap-2">
        <button disabled={busy} className="btn btn-primary flex-1" onClick={() => act("approved")}>{t.trust.approveVerify}</button>
        <button disabled={busy} className="btn btn-ghost flex-1 !text-red-700" onClick={() => act("rejected")}>{t.trust.rejectVerify}</button>
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </div>
  );
}

export function UserStatusButton({ id, status }: { id: number; status: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const [err, setErr] = useState("");
  const [confirm, setConfirm] = useState(false);
  const next = status === "active" ? "suspended" : "active";
  const act = async () => {
    if (next === "suspended" && !confirm) { setConfirm(true); return; }
    try { await post(`/api/admin/users/${id}`, { status: next }); setConfirm(false); router.refresh(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button className={`btn btn-ghost !px-3 !py-1.5 text-sm ${next === "suspended" ? "!text-red-700" : ""}`} onClick={act}>
        {next === "suspended" ? (confirm ? t.trust.suspendConfirm : t.trust.suspend) : t.trust.reactivate}
      </button>
      {err && <span role="alert" className="text-sm text-red-700">{err}</span>}
    </span>
  );
}

export function TwoFactorSetup({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const { t } = useI18n();
  const tr = t.trust;
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(action: string) {
    setBusy(true); setErr("");
    const res = await fetch("/api/account/2fa", { method: "POST", body: JSON.stringify({ action, code }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(json.error); return; }
    if (action === "start") setSetup(json);
    else { setSetup(null); setCode(""); router.refresh(); }
  }

  const codeInput = (
    <div>
      <label className="label" htmlFor="totp">{t.auth.mfaCode}</label>
      <input id="totp" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="input max-w-[220px] text-center font-mono text-xl tracking-[0.3em]" />
    </div>
  );

  if (enabled)
    return (
      <div className="card space-y-4 p-6">
        <p role="status" className="font-semibold text-emerald-800">{tr.mfaOn}</p>
        <p className="text-[15px] text-muted">{tr.mfaOffHint}</p>
        {codeInput}
        {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
        <button disabled={busy} className="btn btn-ghost !text-red-700" onClick={() => call("disable")}>{tr.mfaTurnOff}</button>
      </div>
    );
  return (
    <div className="card space-y-4 p-6">
      <p className="font-semibold">{tr.mfaOff}</p>
      {!setup ? (
        <button disabled={busy} className="btn btn-primary" onClick={() => call("start")}>{tr.mfaStart}</button>
      ) : (
        <>
          <ol className="list-decimal space-y-1 pl-5 text-[15px]">{tr.mfaSteps.map((s) => <li key={s}>{s}</li>)}</ol>
          <div className="flex flex-wrap items-center gap-6">
            <div className="rounded-xl border border-line bg-white p-2" dangerouslySetInnerHTML={{ __html: setup.qr }} />
            <div>
              <p className="text-sm text-muted">{tr.mfaManual}</p>
              <code data-testid="totp-secret" className="mt-1 block break-all rounded-lg bg-paper px-3 py-2 font-mono text-sm">{setup.secret}</code>
            </div>
          </div>
          {codeInput}
          {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
          <button disabled={busy} className="btn btn-primary" onClick={() => call("enable")}>{tr.mfaTurnOn}</button>
        </>
      )}
    </div>
  );
}
