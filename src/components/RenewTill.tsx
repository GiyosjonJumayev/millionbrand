"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

/** Replaces the shop's private link, after one more question. */
export function RenewTill({ brandId }: { brandId: number }) {
  const { t } = useI18n();
  const g = t.coupons;
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function renew() {
    setBusy(true); setError("");
    const res = await fetch(`/api/brands/${brandId}/till`, { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError((await res?.json().catch(() => null))?.error ?? g.failed); return; }
    setAsk(false);
    router.refresh();
  }
  return (
    <div className="mt-4 text-[15px]">
      {!ask ? <p className="text-muted">{g.renewHint} <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={() => setAsk(true)} data-testid="renew-till">{g.renew}</button></p> : (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={g.renew}>
          <span className="mr-1 font-semibold">{g.renewSure}</span>
          <button type="button" className="btn bg-red-700 text-white hover:bg-red-800" disabled={busy} onClick={renew} data-testid="renew-yes">{g.renewYes}</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setAsk(false)}>{g.renewNo}</button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
    </div>
  );
}
