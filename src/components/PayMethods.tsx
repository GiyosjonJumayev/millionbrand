"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

type Method = "payme" | "click" | "stripe" | "demo";

/**
 * Payment method picker. Payme, Click and Stripe send the buyer to the provider; the
 * provider then confirms to our server. The test method marks the order paid on the
 * server without real money, and only when enabled. The browser never marks anything paid.
 */
export function PayMethods({ orderId, amount, amountUzs, methods, expiresAt, children }: { orderId: number; amount: string; amountUzs: string; methods: Method[]; expiresAt: string; children?: React.ReactNode }) {
  const router = useRouter();
  const { lang, t, href } = useI18n();
  const pm = t.pay;
  const c = t.checkout;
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
    if (res.ok) router.push(href(`/dashboard?paid=${orderId}`));
    else { setError((await res.json()).error); setBusy(false); router.refresh(); }
  }
  async function go(provider: Method) {
    setBusy(true); setError("");
    const res = await fetch("/api/payments/start", { method: "POST", body: JSON.stringify({ orderId, provider, lang }) });
    const j = await res.json();
    if (res.ok) window.location.href = j.url;
    else { setError(j.error); setBusy(false); }
  }
  async function cancel() {
    await fetch(`/api/orders/${orderId}`, { method: "DELETE" });
    router.push(href("/dashboard"));
  }

  return (
    <div className="mt-6 space-y-4">
      {/* The server renders this a moment before the browser does, so the seconds can differ. */}
      <p className={`text-[15px] ${left < 120000 ? "text-red-700" : "text-muted"}`} role="timer" suppressHydrationWarning>
        {left > 0 ? fill(c.held, { t: `${mm}:${String(ss).padStart(2, "0")}` }) : c.holdOver}
      </p>
      {(methods.some((m) => m !== "demo") || children) && (
        <div>
          <h2 className="font-semibold">{pm.choose}</h2>
          <div className="mt-3 grid gap-2">
            {methods.filter((m) => m !== "demo").map((m) => (
              <button key={m} disabled={busy || left <= 0} onClick={() => go(m)}
                className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4 text-left hover:border-brand-500 hover:bg-brand-50 disabled:opacity-50">
                <span className={`grid h-11 w-16 shrink-0 place-items-center rounded-lg text-sm font-extrabold text-white ${m === "payme" ? "bg-[#33cccc]" : m === "click" ? "bg-[#0073ff]" : "bg-ink"}`}>
                  {m === "payme" ? "payme" : m === "click" ? "click" : "VISA"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{m === "payme" ? pm.payme : m === "click" ? pm.click : pm.card}</span>
                  <span className="block text-sm text-muted">{m === "payme" ? pm.paymeSub : m === "click" ? pm.clickSub : pm.cardSub}</span>
                </span>
                <span className="font-display text-lg font-bold">{m === "stripe" ? amount : `${amountUzs} ${pm.som}`}</span>
              </button>
            ))}
            {children}
          </div>
          {busy && <p className="mt-2 text-sm text-muted" role="status">{pm.opening}</p>}
        </div>
      )}
      {methods.includes("demo") && (
        <div className="rounded-2xl border-2 border-dashed border-sun bg-sun/10 p-5">
          <p className="font-semibold">{c.test}</p>
          <p className="mt-1 text-[15px] text-muted">{c.testText}</p>
          <button disabled={busy || left <= 0} onClick={pay} className="btn btn-primary mt-4 w-full text-lg">{busy ? c.processing : fill(c.payTest, { price: amount })}</button>
        </div>
      )}
      {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
      <button onClick={cancel} className="btn w-full text-muted">{c.cancel}</button>
    </div>
  );
}
