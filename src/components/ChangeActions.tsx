"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

async function send(url: string, method: string, body?: object) {
  const res = await fetch(url, { method, body: body && JSON.stringify(body) }).catch(() => null);
  return res?.ok ? null : ((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
}

/** The owner takes back what is waiting. The page reloads, because the editor holds the old draft. */
export function WithdrawChange({ brandId }: { brandId: number }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const act = async () => {
    setBusy(true); setErr("");
    const failed = await send(`/api/brands/${brandId}/changes`, "DELETE");
    if (failed === null) window.location.reload();
    else { setBusy(false); setErr(failed || t.page.failed); }
  };
  return (
    <div>
      <button type="button" className="btn btn-ghost !min-h-10" disabled={busy} onClick={act} data-testid="change-withdraw">{t.safety.withdraw}</button>
      {err && <p role="alert" className="mt-1 text-sm text-red-700">{err}</p>}
    </div>
  );
}

/** Approve or decline a change on a public page. */
export function ChangeDecision({ id, version }: { id: number; version: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const act = async (decision: "approved" | "rejected") => {
    setBusy(true); setErr("");
    const failed = await send(`/api/admin/changes/${id}`, "POST", { decision, notes, version });
    if (failed === null) { router.refresh(); return; }
    setBusy(false); setErr(failed || t.page.failed);
  };
  return (
    <div className="mt-4 space-y-2">
      <label className="sr-only" htmlFor={`cnotes-${id}`}>{t.admin.notesLabel}</label>
      <input id={`cnotes-${id}`} className="input" placeholder={t.admin.notes} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn btn-primary flex-1" onClick={() => act("approved")}>{t.safety.approve}</button>
        <button disabled={busy} className="btn btn-ghost flex-1 !text-red-700" onClick={() => act("rejected")}>{t.safety.decline}</button>
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </div>
  );
}
