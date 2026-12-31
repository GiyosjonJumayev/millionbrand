"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

/** Takes a coupon and opens it. A full page load, so the phone keeps a copy that opens without internet. */
export function TakeCoupon({ offer }: { offer: number }) {
  const { t, href } = useI18n();
  const g = t.coupons;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function take() {
    setBusy(true); setError("");
    const res = await fetch("/api/coupons", { method: "POST", body: JSON.stringify({ offer }) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (res?.ok && j?.code) { window.location.assign(href(`/coupon/${j.code}`)); return; }
    setBusy(false); setError(j?.error ?? g.failed);
  }
  return (
    <div>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={take} data-testid="take-coupon">{busy ? g.getting : g.get}</button>
      {error && <p role="alert" className="mt-2 text-[15px] text-red-700">{error}</p>}
    </div>
  );
}

/** While the customer shows the coupon, asks every 4 seconds whether the shop marked it. Quiet without internet. */
export function WatchCoupon({ code }: { code: string }) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const look = async () => {
      if (document.hidden || !navigator.onLine) return;
      if (++n > 300) { clearInterval(id); return; }
      const j = await fetch(`/api/coupons/${code}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (j?.used) { clearInterval(id); router.refresh(); }
    };
    const id = setInterval(look, 4000);
    return () => clearInterval(id);
  }, [code, router]);
  return null;
}
