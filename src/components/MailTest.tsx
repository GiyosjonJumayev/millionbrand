"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

export function MailTest() {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function send() {
    setBusy(true); setMsg(null);
    const res = await fetch("/api/admin/mail-test", { method: "POST" });
    const j = await res.json();
    setMsg(res.ok ? { ok: true, text: fill(t.ops.mailTestSent, { email: j.to }) } : { ok: false, text: j.error });
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button className="btn btn-ghost !min-h-9 text-sm" disabled={busy} onClick={send} data-testid="mail-test">{t.ops.mailTest}</button>
      {msg && <span role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-800" : "text-red-700"}`}>{msg.text}</span>}
    </div>
  );
}
