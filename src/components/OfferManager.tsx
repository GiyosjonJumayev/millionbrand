"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill, num } from "@/i18n/config";
import { COUPON_DAYS } from "@/lib/couponRules";
import type { Offer } from "@/lib/community";
import type { OfferNews } from "@/lib/followers";

export function OfferManager({ brandId, offers, counts, followers, news }: { brandId: number; offers: Offer[]; counts: Record<number, { taken: number; used: number }>; followers: number; news: Record<number, OfferNews> }) {
  const router = useRouter();
  const { t, lang } = useI18n();
  const g = t.growth;
  const c = t.coupons;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [coupon, setCoupon] = useState(true);
  const [tell, setTell] = useState(true);
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setError("");
    const res = await fetch(`/api/brands/${brandId}/offers`, { method: "POST", body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), coupon, tell: followers > 0 && tell }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { form.reset(); router.refresh(); } else setError((await res?.json().catch(() => ({})))?.error ?? c.failed);
  }
  async function end(id: number) {
    await fetch(`/api/brands/${brandId}/offers?offer=${id}`, { method: "DELETE" });
    router.refresh();
  }
  const line = (o: Offer) => {
    const n = counts[o.id] ?? { taken: 0, used: 0 };
    return fill(o.max_coupons != null ? c.lineOf : c.line, { taken: num(n.taken, lang), used: num(n.used, lang), max: num(o.max_coupons ?? 0, lang) });
  };
  return (
    <div className="mt-6 space-y-6">
      {offers.length > 0 && (
        <ul className="space-y-3">
          {offers.map((o) => (
            <li key={o.id} className="card flex flex-wrap items-center gap-3 p-4" data-testid="offer-row">
              <div className="min-w-0 flex-1 basis-60">
                <p className="break-words font-semibold">{o.title}</p>
                <p className="text-sm text-muted">{[o.coupon ? line(o) : o.code && `${g.code}: ${o.code}`, o.ends_at && fill(g.until, { date: o.ends_at })].filter(Boolean).join(" · ")}</p>
                {!!o.coupon && <p className="mt-1 text-sm text-muted">{c.endNote}</p>}
                {news[o.id] && <p className="mt-1 text-sm font-medium text-brand-700" data-testid="offer-news">{fill(t.follow[news[o.id].state], { n: num(news[o.id].sent, lang) })}</p>}
              </div>
              <button className="btn btn-ghost !text-red-700" onClick={() => end(o.id)}>{g.endOffer}</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="card space-y-4 p-6">
        <h2 className="font-display text-xl font-bold">{g.newOffer}</h2>
        <fieldset>
          <legend className="label">{c.kind}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {([[true, c.kindCoupon, c.kindCouponHint], [false, c.kindPlain, c.kindPlainHint]] as const).map(([v, title, hint]) => (
              <label key={String(v)} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${coupon === v ? "border-brand-600 bg-brand-50" : "border-line"}`}>
                <input type="radio" name="kind" className="mt-1 h-4 w-4 shrink-0 accent-brand-600" checked={coupon === v} onChange={() => setCoupon(v)} />
                <span><span className="block font-semibold">{title}</span><span className="block text-sm text-muted">{hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div><label className="label" htmlFor="of-title">{g.offerTitle}</label><input id="of-title" name="title" required maxLength={80} placeholder={g.offerTitleHint} className="input" /></div>
        <div><label className="label" htmlFor="of-details">{g.offerDetails}</label><textarea id="of-details" name="details" rows={2} maxLength={400} className="input" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          {coupon ? (
            <>
              <div>
                <label className="label" htmlFor="of-days">{c.days}</label>
                <select id="of-days" name="days" defaultValue="14" className="input">{COUPON_DAYS.map((n) => <option key={n} value={n}>{n === 1 ? c.day1 : fill(c.daysN, { n })}</option>)}</select>
              </div>
              <div>
                <label className="label" htmlFor="of-max">{c.max}</label>
                <input id="of-max" name="max_coupons" type="number" inputMode="numeric" min={1} max={100000} className="input" aria-describedby="of-max-hint" />
                <p id="of-max-hint" className="mt-1 text-sm text-muted">{c.maxHint}</p>
              </div>
            </>
          ) : <div><label className="label" htmlFor="of-code">{g.code}</label><input id="of-code" name="code" maxLength={30} placeholder="MB10" className="input uppercase" /></div>}
          <div>
            <label className="label" htmlFor="of-ends">{g.endsOn}</label><input id="of-ends" name="ends_at" type="date" className="input" />
            {coupon && <p className="mt-1 text-sm text-muted">{c.endsHint}</p>}
          </div>
        </div>
        {followers > 0 && (
          <label className="flex cursor-pointer gap-3 rounded-xl bg-paper p-4" data-testid="tell">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-brand-600" checked={tell} onChange={(e) => setTell(e.target.checked)} />
            <span><span className="block font-semibold">{fill(t.follow.tell, { n: num(followers, lang) })}</span><span className="block text-sm text-muted">{t.follow.tellHint}</span></span>
          </label>
        )}
        {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
        <button disabled={busy} className="btn btn-primary">{g.addOffer}</button>
      </form>
    </div>
  );
}
