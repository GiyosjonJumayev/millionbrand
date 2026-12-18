"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/client";

export function AuthForm({ mode, demoHint }: { mode: "login" | "register"; demoHint?: boolean }) {
  const router = useRouter();
  const { t, href } = useI18n();
  const a = t.auth;
  const next = useSearchParams().get("next") || href("/dashboard");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) });
    if (res.ok) {
      router.push(next.startsWith("/") && !next.startsWith("//") ? next : href("/dashboard"));
      router.refresh();
    } else {
      setError((await res.json()).error);
      setBusy(false);
    }
  }

  const other = href(mode === "login" ? "/register" : "/login");
  return (
    <div className="mx-auto w-full max-w-md px-4 py-14">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{mode === "login" ? a.welcome : a.create}</h1>
      <p className="mt-2 text-muted">{mode === "login" ? a.welcomeText : a.createText}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {mode === "register" && <div><label className="label" htmlFor="name">{a.name}</label><input id="name" name="name" required autoComplete="name" className="input" /></div>}
        <div><label className="label" htmlFor="email">{a.email}</label><input id="email" name="email" type="email" required autoComplete="email" className="input" /></div>
        <div>
          <label className="label" htmlFor="password">{a.password}</label>
          <input id="password" name="password" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} className="input" />
          {mode === "register" && <p className="mt-1 text-sm text-muted">{a.passwordHint}</p>}
        </div>
        {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
        <button disabled={busy} className="btn btn-primary w-full">{busy ? a.wait : mode === "login" ? a.signIn : a.createBtn}</button>
      </form>
      <p className="mt-6 text-center text-[15px] text-muted">
        {mode === "login" ? a.newHere : a.haveAccount}{" "}
        <Link href={`${other}?next=${encodeURIComponent(next)}`} className="font-semibold text-brand-600 hover:underline">{mode === "login" ? a.createLink : a.signInLink}</Link>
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
