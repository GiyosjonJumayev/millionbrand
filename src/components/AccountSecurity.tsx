"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

export type SessionView = { id: string; device: string; ip: string; seen: string; current: boolean };

export function ChangePassword({ telegramOnly = false }: { telegramOnly?: boolean }) {
  const { t } = useI18n();
  const s = t.security;
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(""); setDone(false);
    const res = await fetch("/api/account/password", { method: "POST", body: JSON.stringify(telegramOnly ? { email, password } : { current, password }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(json.error); return; }
    setCurrent(""); setPassword(""); setDone(true);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      <h2 className="font-display text-xl font-bold">{telegramOnly ? t.tgAuth.addTitle : s.passwordTitle}</h2>
      {telegramOnly ? (
        <>
          <p className="text-[15px] text-muted">{t.tgAuth.addLead}</p>
          <div>
            <label className="label" htmlFor="pw-email">{t.auth.email}</label>
            <input id="pw-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
          </div>
        </>
      ) : (
        <div>
          <label className="label" htmlFor="pw-current">{s.current}</label>
          <input id="pw-current" type={show ? "text" : "password"} autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className="input" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="pw-new">{s.newPassword}</label>
        <div className="flex gap-2">
          <input id="pw-new" type={show ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} className="input" aria-describedby="pw-hint" />
          <button type="button" className="btn btn-ghost shrink-0" onClick={() => setShow(!show)} aria-pressed={show}>{show ? s.hide : s.show}</button>
        </div>
        <p id="pw-hint" className="mt-1 text-sm text-muted">{s.passwordHint}</p>
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      {done && <p role="status" className="text-sm font-semibold text-emerald-800">{telegramOnly ? t.tgAuth.added : s.changed}</p>}
      <button disabled={busy} className="btn btn-primary">{telegramOnly ? t.tgAuth.addSave : s.save}</button>
    </form>
  );
}

export function SessionList({ sessions }: { sessions: SessionView[] }) {
  const { t } = useI18n();
  const s = t.security;
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function end(body: object) {
    setBusy(true); setErr("");
    const res = await fetch("/api/account/sessions", { method: "DELETE", body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) setErr(json.error);
    router.refresh();
  }

  const others = sessions.filter((x) => !x.current);
  return (
    <div className="card p-6">
      <h2 className="font-display text-xl font-bold">{s.sessionsTitle}</h2>
      <p className="mt-1 text-[15px] text-muted">{s.sessionsLead}</p>
      <ul className="mt-4 divide-y divide-line" data-testid="sessions">
        {sessions.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-semibold">
                {x.device}
                {x.current && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">{s.thisDevice}</span>}
              </p>
              <p className="text-sm text-muted">{fill(s.lastActive, { when: x.seen })}{x.ip && <> · {fill(s.address, { ip: x.ip })}</>}</p>
            </div>
            {!x.current && <button disabled={busy} className="btn btn-ghost !text-red-700" onClick={() => end({ id: x.id })}>{s.revoke}</button>}
          </li>
        ))}
      </ul>
      {others.length === 0
        ? <p className="mt-2 text-sm text-muted">{s.noOthers}</p>
        : <button disabled={busy} className="btn btn-ghost mt-3 !text-red-700" onClick={() => end({ others: true })}>{s.revokeOthers}</button>}
      {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
    </div>
  );
}
