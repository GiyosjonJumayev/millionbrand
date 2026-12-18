"use client";

import { useState } from "react";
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
