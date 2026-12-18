"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

export function AuthForm({ mode, demoHint }: { mode: "login" | "register"; demoHint?: boolean }) {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/dashboard";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) });
    if (res.ok) {
      router.push(next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
      router.refresh();
    } else {
      setError((await res.json()).error);
      setBusy(false);
    }
  }

  const other = mode === "login" ? "/register" : "/login";
  return (
    <div className="mx-auto w-full max-w-md px-4 py-14">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{mode === "login" ? "Welcome back" : "Create your advertiser account"}</h1>
      <p className="mt-2 text-muted">{mode === "login" ? "Sign in to manage your brand and placements." : "Free to create. You only pay when you claim space on the wall."}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {mode === "register" && <div><label className="label" htmlFor="name">Your name</label><input id="name" name="name" required autoComplete="name" className="input" /></div>}
        <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" required autoComplete="email" className="input" /></div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} className="input" />
          {mode === "register" && <p className="mt-1 text-sm text-muted">At least 8 characters.</p>}
        </div>
        {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
        <button disabled={busy} className="btn btn-primary w-full">{busy ? "One moment…" : mode === "login" ? "Sign in" : "Create account"}</button>
      </form>
      <p className="mt-6 text-center text-[15px] text-muted">
        {mode === "login" ? "New to Million Brands? " : "Already have an account? "}
        <Link href={`${other}?next=${encodeURIComponent(next)}`} className="font-semibold text-brand-600 hover:underline">{mode === "login" ? "Create an account" : "Sign in"}</Link>
      </p>
      {demoHint && mode === "login" && (
        <div className="mt-8 rounded-xl bg-paper p-4 text-sm text-muted">
          <p className="font-semibold text-ink">Demo accounts</p>
          <p className="mt-1">Advertiser: demo@millionbrands.test / demo1234</p>
          <p>Admin: admin@millionbrands.test / admin1234</p>
        </div>
      )}
    </div>
  );
}
