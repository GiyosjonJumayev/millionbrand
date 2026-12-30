"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

/** On the customer's private booking page: cancel, after one more question. */
export function CancelBooking({ token }: { token: string }) {
  const { t } = useI18n();
  const g = t.booking;
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Coming back from Telegram, the page shows that the reminder is on.
  useEffect(() => {
    const on = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [router]);
  async function cancel() {
    setBusy(true); setErr("");
    const res = await fetch(`/api/bookings/${token}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) setErr((await res?.json().catch(() => null))?.error ?? g.failed);
    else setAsk(false);
    setBusy(false);
    router.refresh();
  }
  return (
    <div>
      {!ask ? <button type="button" className="btn btn-ghost text-red-700" onClick={() => setAsk(true)}>{g.cancel}</button> : (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={g.cancelSure}>
          <span className="mr-1 font-semibold">{g.cancelSure}</span>
          <button type="button" className="btn bg-red-700 text-white hover:bg-red-800" disabled={busy} onClick={cancel}>{g.cancelYes}</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setAsk(false)}>{g.keep}</button>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-red-700">{err}</p>}
    </div>
  );
}
