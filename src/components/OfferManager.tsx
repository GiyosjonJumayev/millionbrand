"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import type { Offer } from "@/lib/community";

export function OfferManager({ brandId, offers }: { brandId: number; offers: Offer[] }) {
  const router = useRouter();
  const { t } = useI18n();
  const g = t.growth;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setError("");
    const res = await fetch(`/api/brands/${brandId}/offers`, { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    setBusy(false);
    if (res.ok) { form.reset(); router.refresh(); } else setError((await res.json().catch(() => ({}))).error);
  }
  async function end(id: number) {
    await fetch(`/api/brands/${brandId}/offers?offer=${id}`, { method: "DELETE" });
    router.refresh();
  }
  return (
    <div className="mt-6 space-y-6">
      {offers.length > 0 && (
        <ul className="space-y-3">
          {offers.map((o) => (
            <li key={o.id} className="card flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{o.title}</p>
                <p className="text-sm text-muted">{[o.code && `${g.code}: ${o.code}`, o.ends_at && fill(g.until, { date: o.ends_at })].filter(Boolean).join(" · ")}</p>
              </div>
              <button className="btn btn-ghost !text-red-700" onClick={() => end(o.id)}>{g.endOffer}</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="card space-y-4 p-6">
        <h2 className="font-display text-xl font-bold">{g.newOffer}</h2>
        <div><label className="label" htmlFor="of-title">{g.offerTitle}</label><input id="of-title" name="title" required maxLength={80} placeholder={g.offerTitleHint} className="input" /></div>
        <div><label className="label" htmlFor="of-details">{g.offerDetails}</label><textarea id="of-details" name="details" rows={2} maxLength={400} className="input" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="of-code">{g.code}</label><input id="of-code" name="code" maxLength={30} placeholder="MB10" className="input uppercase" /></div>
          <div><label className="label" htmlFor="of-ends">{g.endsOn}</label><input id="of-ends" name="ends_at" type="date" className="input" /></div>
        </div>
        {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
        <button disabled={busy} className="btn btn-primary">{g.addOffer}</button>
      </form>
    </div>
  );
}
