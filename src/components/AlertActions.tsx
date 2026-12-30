"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AlertTest({ label, telegram, email, failed }: { label: string; telegram: string; email: string; failed: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function send() {
    setBusy(true); setMsg(null);
    const res = await fetch("/api/admin/alerts", { method: "POST" }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setMsg(res?.ok && j?.via ? { ok: true, text: j.via === "telegram" ? telegram : email } : { ok: false, text: j?.error ?? failed });
    setBusy(false);
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button className="btn btn-ghost" disabled={busy} onClick={send} data-testid="alert-test">{label}</button>
      {msg && <span role={msg.ok ? "status" : "alert"} className={`text-[15px] ${msg.ok ? "text-emerald-800" : "text-red-700"}`}>{msg.text}</span>}
    </div>
  );
}

export function MarkFixed({ id, label }: { id: number; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function fix() {
    setBusy(true);
    await fetch("/api/admin/alerts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    setBusy(false);
    router.refresh();
  }
  return <button className="btn btn-ghost !min-h-9 text-sm" disabled={busy} onClick={fix} data-testid="mark-fixed">{label}</button>;
}
