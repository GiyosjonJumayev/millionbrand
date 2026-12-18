"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

/** "Have a partner code?" on the checkout page. */
export function PromoForm({ orderId }: { orderId: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const g = t.growth;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    const res = await fetch(`/api/orders/${orderId}/promo`, { method: "POST", body: JSON.stringify({ code: new FormData(e.currentTarget).get("code") }) });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError((await res.json().catch(() => ({}))).error);
  }
  if (!open) return <button className="mt-4 text-[15px] font-semibold text-brand-600 hover:underline" onClick={() => setOpen(true)}>{g.havePromo}</button>;
  return (
    <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1"><label className="label" htmlFor="promo">{g.promoLabel}</label><input id="promo" name="code" required autoCapitalize="characters" className="input uppercase" /></div>
      <button disabled={busy} className="btn btn-ghost">{g.apply}</button>
      {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
    </form>
  );
}
