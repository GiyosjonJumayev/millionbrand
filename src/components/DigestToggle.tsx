"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";

/** Weekly summary on or off, for the signed-in person. */
export function DigestToggle({ initial, channel }: { initial: boolean; channel: string }) {
  const { t } = useI18n();
  const g = t.digest;
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState("");
  async function change(v: boolean) {
    setOn(v); setMsg("");
    const res = await fetch("/api/me/digest", { method: "POST", body: JSON.stringify({ on: v }) }).catch(() => null);
    if (!res?.ok) { setOn(!v); setMsg(g.failed); return; }
    setMsg(v ? g.savedOn : g.savedOff);
  }
  return (
    <div>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" data-testid="digest-on" className="mt-1 h-5 w-5 accent-brand-600" checked={on} onChange={(e) => change(e.target.checked)} />
        <span><b>{g.toggle}</b><br /><span className="text-muted">{channel}</span></span>
      </label>
      {msg && <p role="status" className="mt-2 text-sm text-emerald-700">{msg}</p>}
    </div>
  );
}
