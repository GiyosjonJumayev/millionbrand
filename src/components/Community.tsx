"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { Honeypot } from "./Honeypot";

export function Stars({ value, size = 16, label }: { value: number; size?: number; label?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label ?? `${value} / 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill={i <= Math.round(value) ? "#f5b700" : "#e5e7eb"} />
        </svg>
      ))}
    </span>
  );
}

export function CopyCode({ code }: { code: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="rounded-lg border border-dashed border-brand-600 bg-white px-3 py-1.5 font-mono text-sm font-bold text-brand-700"
      onClick={() => { navigator.clipboard?.writeText(code); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {code} <span className="ml-1 font-sans text-xs font-medium text-muted">{done ? t.growth.copied : t.growth.copy}</span>
    </button>
  );
}

export function ReviewForm({ brandId, existing, signedIn, loginHref }: { brandId: number; existing?: { rating: number; body: string; status: string }; signedIn: boolean; loginHref: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const g = t.growth;
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(existing?.status === "pending" ? { ok: true, text: g.reviewPending } : null);
  const [busy, setBusy] = useState(false);
  if (!signedIn) return <a href={loginHref} className="btn btn-ghost">{g.signInToReview}</a>;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const body = Object.fromEntries(new FormData(e.currentTarget));
    const res = await fetch(`/api/brands/${brandId}/reviews`, { method: "POST", body: JSON.stringify({ ...body, rating }) });
    setBusy(false);
    if (res.ok) { setMsg({ ok: true, text: g.reviewPending }); router.refresh(); }
    else setMsg({ ok: false, text: (await res.json().catch(() => ({}))).error });
  }
  return (
    <form onSubmit={submit} className="relative space-y-3">
      <Honeypot />
      <fieldset>
        <legend className="label">{g.yourRating}</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((i) => (
            <button key={i} type="button" aria-label={fill(g.starsN, { n: i })} aria-pressed={rating === i} onClick={() => setRating(i)} className="rounded p-0.5 hover:scale-110">
              <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill={i <= rating ? "#f5b700" : "#e5e7eb"} /></svg>
            </button>
          ))}
        </div>
      </fieldset>
      <div><label className="label" htmlFor="rv-body">{g.yourReview}</label><textarea id="rv-body" name="body" required minLength={10} rows={3} defaultValue={existing?.body} className="input" /></div>
      {msg && <p role="status" className={`text-[15px] ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
      <button disabled={busy} className="btn btn-primary">{existing ? g.updateReview : g.sendReview}</button>
    </form>
  );
}

export function ReplyForm({ reviewId, existing }: { reviewId: number; existing: string | null }) {
  const router = useRouter();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  if (!open) return <button className="mt-2 text-sm font-semibold text-brand-600 hover:underline" onClick={() => setOpen(true)}>{existing ? t.growth.editReply : t.growth.reply}</button>;
  return (
    <form className="mt-2 space-y-2" onSubmit={async (e) => {
      e.preventDefault();
      const res = await fetch(`/api/reviews/${reviewId}`, { method: "POST", body: JSON.stringify({ reply: new FormData(e.currentTarget).get("reply") }) });
      if (res.ok) { setOpen(false); router.refresh(); } else setErr((await res.json().catch(() => ({}))).error);
    }}>
      <textarea name="reply" required rows={2} defaultValue={existing ?? ""} className="input" aria-label={t.growth.reply} />
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      <button className="btn btn-ghost">{t.growth.sendReply}</button>
    </form>
  );
}

const FOUND = "mb_hunt";
const readFound = (): Record<string, number[]> => { try { return JSON.parse(localStorage.getItem(FOUND) || "{}"); } catch { return {}; } };

/** Shown on a brand page that hides a prize: remembers the find on this device. */
export function PrizeFound({ huntId, spotId, hunt, prize, code }: { huntId: number; spotId: number; hunt: string; prize: string; code: string }) {
  const { t } = useI18n();
  useEffect(() => {
    const f = readFound();
    const list = new Set(f[huntId] ?? []);
    list.add(spotId);
    localStorage.setItem(FOUND, JSON.stringify({ ...f, [huntId]: [...list] }));
  }, [huntId, spotId]);
  return (
    <div className="rounded-2xl bg-sun/30 p-5" role="status">
      <p className="text-sm font-semibold uppercase tracking-wide text-ink/70">{hunt}</p>
      <p className="mt-1 font-display text-2xl font-extrabold">{t.growth.found}</p>
      <p className="mt-1 text-[17px]">{prize}</p>
      {code && <div className="mt-3"><CopyCode code={code} /></div>}
    </div>
  );
}

/** Home page banner: hints and how many prizes this device has found. */
export function HuntBanner({ huntId, name, hints, ends }: { huntId: number; name: string; hints: { id: number; hint: string }[]; ends: string }) {
  const { t } = useI18n();
  const [found, setFound] = useState<number[]>([]);
  useEffect(() => setFound(readFound()[huntId] ?? []), [huntId]);
  return (
    <section className="wrap mt-10" aria-labelledby="hunt-title">
      <div className="rounded-3xl bg-ink p-6 text-white sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-sun">{t.growth.huntKicker}</p>
        <h2 id="hunt-title" className="mt-1 font-display text-3xl font-extrabold">{name}</h2>
        <p className="mt-2 text-white/80">{fill(t.growth.huntLead, { n: hints.length, date: ends.slice(0, 10) })}</p>
        <p className="mt-3 font-semibold text-sun" data-testid="hunt-progress">{fill(t.growth.huntFound, { found: found.length, n: hints.length })}</p>
        <ol className="mt-4 grid gap-2 sm:grid-cols-2">
          {hints.map((h, i) => (
            <li key={h.id} className={`rounded-xl px-4 py-3 text-[15px] ${found.includes(h.id) ? "bg-sun text-ink" : "bg-white/10"}`}>
              <span className="mr-2 font-bold">{found.includes(h.id) ? "✓" : i + 1}</span>{h.hint}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
