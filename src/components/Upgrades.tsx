"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

/** Buy a featured week or a category sponsorship: opens the normal checkout. */
export function UpgradeBuy({ brandId, kind, weekPrice }: { brandId: number; kind: "featured" | "sponsor"; weekPrice: string }) {
  const { lang, t } = useI18n();
  const g = t.growth;
  const [weeks, setWeeks] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function buy() {
    setBusy(true); setError("");
    const res = await fetch(`/api/brands/${brandId}/upgrades`, { method: "POST", body: JSON.stringify({ kind, weeks, lang }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = j.checkoutUrl;
    else { setError(j.error); setBusy(false); }
  }
  return (
    <div className="mt-4 flex flex-wrap items-end gap-2">
      <div>
        <label className="label" htmlFor={`${kind}-weeks`}>{g.weeks}</label>
        <select id={`${kind}-weeks`} className="input w-auto" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{fill(g.weeksN, { n })}</option>)}
        </select>
      </div>
      <button disabled={busy} className="btn btn-primary" onClick={buy} data-testid={`buy-${kind}`}>{fill(g.buyFor, { price: weekPrice, n: weeks })}</button>
      {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** "Add a launch week" card on the checkout page of a wall-space order. */
export function LaunchBoost({ orderId, on, price, full, brand }: { orderId: number; on: boolean; price: string; full: string; brand: string }) {
  const { t } = useI18n();
  const r = t.revenue;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    setBusy(true); setError("");
    const res = await fetch(`/api/orders/${orderId}/boost`, { method: "POST", body: JSON.stringify({ on: !on }) });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError((await res.json().catch(() => ({}))).error);
  }
  return (
    <div className={`mt-4 rounded-2xl border-2 p-5 ${on ? "border-emerald-500 bg-emerald-50" : "border-dashed border-brand-200 bg-brand-50"}`} data-testid="launch-boost">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-lg font-bold">{r.boostTitle} <span className="ml-1 rounded-full bg-sun px-2 py-0.5 align-middle text-xs font-bold text-ink">{r.boostSave}</span></p>
          <p className="mt-1 text-[15px] text-ink/80">{fill(r.boostText, { brand, price, full })}</p>
        </div>
      </div>
      <button disabled={busy} onClick={toggle} className={`btn mt-3 ${on ? "btn-ghost" : "btn-primary"}`} data-testid="boost-toggle">
        {on ? r.boostRemove : fill(r.boostAdd, { price })}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** Book a date as Brand of the day: opens the normal checkout. */
export function SpotlightBuy({ brandId, price, taken, mine, min, max }: { brandId: number; price: string; taken: string[]; mine: string[]; min: string; max: string }) {
  const { lang, t } = useI18n();
  const r = t.revenue;
  const firstFree = (() => {
    const d = new Date(min + "T00:00:00Z");
    for (let i = 0; i < 70; i++, d.setUTCDate(d.getUTCDate() + 1)) {
      const s = d.toISOString().slice(0, 10);
      if (!taken.includes(s)) return s;
    }
    return min;
  })();
  const [day, setDay] = useState(firstFree);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isTaken = taken.includes(day);
  async function buy() {
    setBusy(true); setError("");
    const res = await fetch(`/api/brands/${brandId}/upgrades`, { method: "POST", body: JSON.stringify({ kind: "spotlight", day, lang }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = j.checkoutUrl;
    else { setError(j.error); setBusy(false); }
  }
  return (
    <div className="mt-4">
      {mine.length > 0 && <p role="status" className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{fill(r.spotlightMine, { dates: mine.join(", ") })}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor="spotlight-day">{r.spotlightDate}</label>
          <input id="spotlight-day" type="date" className="input w-auto" min={min} max={max} value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <button disabled={busy || isTaken} className="btn btn-primary" onClick={buy} data-testid="buy-spotlight">{fill(r.spotlightBuy, { price })}</button>
      </div>
      {isTaken && <p className="mt-2 text-sm text-amber-800">{r.spotlightTaken}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** Book an ad slot: a search word, or the top of the brand's own business type. */
export function AdBuy({ brandId, category, wordPrice, categoryPrice }: { brandId: number; category: string; wordPrice: string; categoryPrice: string }) {
  const { lang, t } = useI18n();
  const g = t.growth, a = t.ads;
  const [adKind, setAdKind] = useState<"search" | "category">("search");
  const [word, setWord] = useState("");
  const [weeks, setWeeks] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function buy() {
    setBusy(true); setError("");
    const res = await fetch(`/api/brands/${brandId}/upgrades`, { method: "POST", body: JSON.stringify({ kind: "ad", adKind, target: adKind === "search" ? word : category, weeks, lang }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = j.checkoutUrl;
    else { setError(j.error ?? a.failed); setBusy(false); }
  }
  const cat = (t.categories as Record<string, string>)[category] ?? category;
  return (
    <div className="mt-4 space-y-3">
      <div role="radiogroup" aria-label={a.whereLabel} className="grid gap-2 sm:grid-cols-2">
        {(["search", "category"] as const).map((k) => (
          <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-[15px] ${adKind === k ? "border-brand-600 bg-brand-50" : "border-line"}`}>
            <input type="radio" name="ad-kind" value={k} checked={adKind === k} onChange={() => setAdKind(k)} className="mt-1 accent-brand-600" data-testid={`ad-kind-${k}`} />
            <span><b>{k === "search" ? a.searchOption : fill(a.categoryOption, { category: cat })}</b><br />
              <span className="text-sm text-muted">{fill(a.perWeek, { price: k === "search" ? wordPrice : categoryPrice })}</span></span>
          </label>
        ))}
      </div>
      {adKind === "search" && (
        <div>
          <label className="label" htmlFor="ad-word">{a.wordLabel}</label>
          <input id="ad-word" className="input" maxLength={40} value={word} placeholder={a.wordPh} onChange={(e) => setWord(e.target.value)} />
          <p className="mt-1 text-sm text-muted">{a.wordHint}</p>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor="ad-weeks">{g.weeks}</label>
          <select id="ad-weeks" className="input w-auto" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{fill(g.weeksN, { n })}</option>)}
          </select>
        </div>
        <button disabled={busy || (adKind === "search" && word.trim().length < 2)} className="btn btn-primary" onClick={buy} data-testid="buy-ad">
          {fill(g.buyFor, { price: adKind === "search" ? wordPrice : categoryPrice, n: weeks })}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
