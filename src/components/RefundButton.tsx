"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

/** Two-step refund: first click asks, second click refunds. */
export function RefundButton({ orderId }: { orderId: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "confirm" | "busy">("idle");
  const [msg, setMsg] = useState("");
  async function refund() {
    setStep("busy");
    const res = await fetch(`/api/admin/orders/${orderId}/refund`, { method: "POST", body: "{}" });
    const j = await res.json();
    setMsg(!res.ok ? j.error : j.manual?.includes("bank") ? t.bank.refundManual : j.manual?.length ? fill(t.pay.refundManual, { provider: j.manual.join(", ") }) : t.pay.refunded);
    setStep("idle");
    router.refresh();
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {step === "confirm"
        ? <button className="btn btn-ghost !min-h-9 text-sm !text-red-700" onClick={refund}>{t.pay.confirmRefund}</button>
        : <button className="btn btn-ghost !min-h-9 text-sm" disabled={step === "busy"} onClick={() => setStep("confirm")}>{t.pay.refund}</button>}
      {msg && <span role="status" className="text-sm text-muted">{msg}</span>}
    </span>
  );
}

/** Ticks off a Click or bank refund after the money was sent back: neither tells us. */
export function MarkReturned({ orderId }: { orderId: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function done() {
    setBusy(true); setErr("");
    const res = await fetch(`/api/admin/orders/${orderId}/refund`, { method: "POST", body: JSON.stringify({ returned: true }) });
    if (!res.ok) setErr((await res.json()).error);
    setBusy(false);
    router.refresh();
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button className="btn btn-ghost !min-h-9 text-sm" disabled={busy} onClick={done}>{t.pay.markReturned}</button>
      {err && <span role="alert" className="text-sm">{err}</span>}
    </span>
  );
}
