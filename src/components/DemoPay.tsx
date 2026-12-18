"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Test checkout used until a real provider is connected. It never asks for card details.
 * The server marks the order paid; the browser cannot.
 */
export function DemoPay({ orderId, amount, expiresAt }: { orderId: number; amount: string; expiresAt: string }) {
  const router = useRouter();
  const [left, setLeft] = useState(() => new Date(expiresAt).getTime() - Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setInterval(() => setLeft(new Date(expiresAt).getTime() - Date.now()), 1000);
    return () => clearInterval(t);
  }, [expiresAt]);

  const mm = Math.max(0, Math.floor(left / 60000)), ss = Math.max(0, Math.floor((left % 60000) / 1000));

  async function pay() {
    setBusy(true);
    const res = await fetch("/api/payments/demo/confirm", { method: "POST", body: JSON.stringify({ orderId }) });
    if (res.ok) router.push(`/dashboard?paid=${orderId}`);
    else { setError((await res.json()).error); setBusy(false); router.refresh(); }
  }
  async function cancel() {
    await fetch(`/api/orders/${orderId}`, { method: "DELETE" });
    router.push("/dashboard");
  }

  return (
    <div className="mt-6 space-y-4">
      <p className={`text-[15px] ${left < 120000 ? "text-red-700" : "text-muted"}`} role="timer">
        {left > 0 ? `Your spot is held for ${mm}:${String(ss).padStart(2, "0")}.` : "Your hold has run out."}
      </p>
      <div className="rounded-2xl border-2 border-dashed border-sun bg-sun/10 p-5">
        <p className="font-semibold">Test payment</p>
        <p className="mt-1 text-[15px] text-muted">Real payments are switched off on this server, so no card is needed and no money moves. Connect Stripe, Payme or Click to take real payments.</p>
        <button disabled={busy || left <= 0} onClick={pay} className="btn btn-primary mt-4 w-full text-lg">{busy ? "Processing…" : `Pay ${amount} (test)`}</button>
      </div>
      {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
      <button onClick={cancel} className="btn w-full text-muted">Cancel and release this spot</button>
    </div>
  );
}
