"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { homeOf, readWho } from "./AccountNav";
import { Honeypot } from "./Honeypot";
import { SignupCodeField, useSignupCode } from "./SignupCode";
import { TelegramSignIn } from "./TelegramSignIn";

export function AuthForm({ mode, demoHint, telegram }: { mode: "login" | "register"; demoHint?: boolean; telegram?: boolean }) {
  const router = useRouter();
  const { t, href } = useI18n();
  const a = t.auth;
  const wanted = useSearchParams().get("next") ?? "";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mfa, setMfa] = useState(false);
  const signup = useSignupCode();

  const done = () => {
    // Everyone lands on their own dashboard: admins on the site's, owners on their business's.
    const home = homeOf(readWho() || "u"), other = home === "/admin" ? /^(\/\w\w)?\/dashboard\/?$/ : /^(\/\w\w)?\/admin(\/|$)/;
    router.push(/^\/(?![/\\])/.test(wanted) && !other.test(wanted) ? wanted : href(home));
    router.refresh();
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const url = mfa ? "/api/auth/2fa" : `/api/auth/${mode}`;
    const data: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget));
    if (mode === "register" && !mfa) Object.assign(data, signup.fields());
    const res = await fetch(url, { method: "POST", body: JSON.stringify(data) });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.mfa) {
      setMfa(true);
      setBusy(false);
    } else if (res.ok) done();
    else {
      setError(json.error);
      setBusy(false);
    }
  }

  const other = href(mode === "login" ? "/register" : "/login");
  if (mfa)
    return (
      <div className="mx-auto w-full max-w-md px-4 py-14">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{a.mfaTitle}</h1>
        <p className="mt-2 text-muted">{a.mfaText}</p>
        <form method="post" onSubmit={submit} className="mt-8 space-y-4">
          <div>
            <label className="label" htmlFor="code">{a.mfaCode}</label>
            <input id="code" name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} autoFocus className="input text-center font-mono text-2xl tracking-[0.4em]" />
          </div>
          {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
          <button disabled={busy} className="btn btn-primary w-full">{busy ? a.wait : a.mfaVerify}</button>
        </form>
        <button className="mt-6 w-full text-center text-[15px] text-muted hover:underline" onClick={() => { setMfa(false); setError(""); }}>{a.mfaBack}</button>
      </div>
    );

  return (
    <div className="mx-auto w-full max-w-md px-4 py-14">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{mode === "login" ? a.welcome : a.create}</h1>
      <p className="mt-2 text-muted">{mode === "login" ? a.welcomeText : a.createText}</p>
      <form method="post" onSubmit={submit} className="relative mt-8 space-y-4">
        {mode === "register" && <Honeypot />}
        {mode === "register" && <div><label className="label" htmlFor="name">{a.name}</label><input id="name" name="name" required autoComplete="name" className="input" /></div>}
        <div><label className="label" htmlFor="email">{a.email}</label><input id="email" name="email" type="email" required autoComplete="email" className="input" /></div>
        <div>
          <div className="flex items-baseline justify-between">
            <label className="label" htmlFor="password">{a.password}</label>
            {mode === "login" && <Link href={href("/forgot")} className="text-sm font-semibold text-brand-600 hover:underline">{a.forgot}</Link>}
          </div>
          <input id="password" name="password" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} className="input" />
          {mode === "register" && <p className="mt-1 text-sm text-muted">{a.passwordHint}</p>}
        </div>
        {mode === "register" && <SignupCodeField id="signup-code" code={signup.code} setCode={signup.setCode} />}
        {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
        <button disabled={busy} className="btn btn-primary w-full">{busy ? a.wait : mode === "login" ? a.signIn : a.createBtn}</button>
      </form>
      {telegram && <TelegramSignIn onDone={done} code={mode === "register" ? signup.fields : undefined} />}
      <p className="mt-6 text-center text-[15px] text-muted">
        {mode === "login" ? a.newHere : a.haveAccount}{" "}
        <Link href={`${other}${wanted ? `?next=${encodeURIComponent(wanted)}` : ""}`} className="font-semibold text-brand-600 hover:underline">{mode === "login" ? a.createLink : a.signInLink}</Link>
      </p>
      {demoHint && mode === "login" && (
        <div className="mt-8 rounded-xl bg-paper p-4 text-sm text-muted">
          <p className="font-semibold text-ink">{a.demo}</p>
          <p className="mt-1">{a.demoAdvertiser}: demo@millionbrands.test / demo1234</p>
          <p>{a.demoAdmin}: admin@millionbrands.test / admin1234</p>
        </div>
      )}
    </div>
  );
}
