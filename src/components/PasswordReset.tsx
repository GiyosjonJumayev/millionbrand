"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { Honeypot } from "./Honeypot";

async function post(url: string, body: object) {
  const res = await fetch(url, { method: "POST", body: JSON.stringify(body) });
  return { ok: res.ok, json: await res.json().catch(() => ({})) };
}

export function ForgotForm() {
  const { t, lang, href } = useI18n();
  const a = t.auth;
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await post("/api/auth/forgot", { ...Object.fromEntries(new FormData(e.currentTarget)), lang });
    setBusy(false);
    if (r.ok) setSent(true); else setError(r.json.error);
  }
  return (
    <div className="mx-auto w-full max-w-md px-4 py-14">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{a.forgotTitle}</h1>
      {sent ? (
        <p role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-[15px] text-emerald-900">{a.forgotSent}</p>
      ) : (
        <>
          <p className="mt-2 text-muted">{a.forgotText}</p>
          <form method="post" onSubmit={submit} className="relative mt-8 space-y-4">
            <Honeypot />
            <div><label className="label" htmlFor="email">{a.email}</label><input id="email" name="email" type="email" required autoComplete="email" className="input" /></div>
            {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
            <button disabled={busy} className="btn btn-primary w-full">{busy ? a.wait : a.forgotSend}</button>
          </form>
        </>
      )}
      <p className="mt-6 text-center text-[15px]"><Link href={href("/login")} className="font-semibold text-brand-600 hover:underline">{a.backToSignIn}</Link></p>
    </div>
  );
}

export function ResetForm() {
  const { t, href } = useI18n();
  const a = t.auth;
  const token = useSearchParams().get("token") ?? "";
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("password") !== f.get("confirm")) { setError(a.resetMismatch); return; }
    setBusy(true); setError("");
    const r = await post("/api/auth/reset", { token, password: f.get("password") });
    setBusy(false);
    if (r.ok) setDone(true); else setError(r.json.error);
  }
  return (
    <div className="mx-auto w-full max-w-md px-4 py-14">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{a.resetTitle}</h1>
      {done ? (
        <>
          <p role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-[15px] text-emerald-900">{a.resetDone}</p>
          <Link href={href("/login")} className="btn btn-primary mt-6 w-full">{a.signIn}</Link>
        </>
      ) : !token ? (
        <p role="alert" className="mt-6 text-red-700">{t.errors["This reset link has expired or was already used. Ask for a new one."]}</p>
      ) : (
        <form method="post" onSubmit={submit} className="mt-8 space-y-4">
          <div><label className="label" htmlFor="password">{a.newPassword}</label><input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="input" /><p className="mt-1 text-sm text-muted">{a.passwordHint}</p></div>
          <div><label className="label" htmlFor="confirm">{a.confirmPassword}</label><input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" /></div>
          {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
          <button disabled={busy} className="btn btn-primary w-full">{busy ? a.wait : a.resetSave}</button>
        </form>
      )}
    </div>
  );
}
