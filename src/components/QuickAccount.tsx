"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { Honeypot } from "./Honeypot";
import { SignupCodeField, useSignupCode } from "./SignupCode";
import { TelegramSignIn } from "./TelegramSignIn";

/**
 * Sign-up (or sign-in) inside the checkout, so a visitor who has already picked a spot and filled in the brand
 * doesn't lose it to a page change. Calls onDone once the session cookie is set.
 */
export function QuickAccount({ onDone, telegram, next, title, lead }: { onDone: () => void; telegram?: boolean; next: string; title?: string; lead?: string }) {
  const { t, href } = useI18n();
  const a = t.auth;
  const [mode, setMode] = useState<"register" | "login">("register");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = useSignupCode();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const data: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget));
    if (mode === "register") Object.assign(data, signup.fields());
    const res = await fetch(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(data) });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.mfa) {
      // Two-step sign-in needs its own page; the spot is chosen again afterwards.
      window.location.href = href(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    if (!res.ok) {
      setError(json.error);
      setBusy(false);
      return;
    }
    onDone();
  }

  return (
    <div className="card p-5" data-testid="quick-account">
      <h2 className="font-display text-xl font-bold">{title ?? t.advertise.accountTitle}</h2>
      <p className="mt-1 text-[15px] text-muted">{lead ?? t.advertise.accountLead}</p>
      <form onSubmit={submit} className="relative mt-4 space-y-3">
        {mode === "register" && <Honeypot />}
        {mode === "register" && (
          <div><label className="label" htmlFor="qa-name">{a.name}</label><input id="qa-name" name="name" required autoComplete="name" className="input" /></div>
        )}
        <div><label className="label" htmlFor="qa-email">{a.email}</label><input id="qa-email" name="email" type="email" required autoComplete="email" className="input" /></div>
        <div>
          <label className="label" htmlFor="qa-password">{a.password}</label>
          <input id="qa-password" name="password" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} className="input" />
          {mode === "register" && <p className="mt-1 text-sm text-muted">{a.passwordHint}</p>}
        </div>
        {mode === "register" && <SignupCodeField id="qa-code" code={signup.code} setCode={signup.setCode} />}
        {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
        <button disabled={busy} className="btn btn-primary w-full" data-testid="quick-submit">{busy ? a.wait : mode === "login" ? a.signIn : a.createBtn}</button>
      </form>
      {telegram && <TelegramSignIn onDone={onDone} code={mode === "register" ? signup.fields : undefined} />}
      <p className="mt-4 text-center text-[15px] text-muted">
        {mode === "register" ? a.haveAccount : a.newHere}{" "}
        <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={() => { setMode(mode === "register" ? "login" : "register"); setError(""); }}>
          {mode === "register" ? a.signInLink : a.createLink}
        </button>
      </p>
    </div>
  );
}
