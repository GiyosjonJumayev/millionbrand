"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

async function post(url: string, body: object) {
  const res = await fetch(url, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json()).error);
}

export function ReviewActions({ placementId }: { placementId: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (decision: "approved" | "rejected") => {
    setBusy(true); setErr("");
    try { await post("/api/admin/moderate", { placementId, decision, notes }); router.refresh(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="mt-4 space-y-2">
      <label className="sr-only" htmlFor={`notes-${placementId}`}>{t.admin.notesLabel}</label>
      <input id={`notes-${placementId}`} className="input" placeholder={t.admin.notes} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn btn-primary flex-1" onClick={() => act("approved")}>{t.admin.approve}</button>
        <button disabled={busy} className="btn btn-ghost flex-1 !text-red-700" onClick={() => act("rejected")}>{t.admin.reject}</button>
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </div>
  );
}

export function BrandToggles({ brandId, verified, featured }: { brandId: number; verified: boolean; featured: boolean }) {
  const router = useRouter();
  const { t } = useI18n();
  const act2 = async (body: object) => { await post(`/api/admin/brands/${brandId}`, body); router.refresh(); };
  return (
    <div className="flex gap-3 py-1">
      <label className="flex items-center gap-1.5"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={verified} onChange={(e) => act2({ verified: e.target.checked })} /> {t.admin.verified}</label>
      <label className="flex items-center gap-1.5"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={featured} onChange={(e) => act2({ featured: e.target.checked })} /> {t.admin.featured}</label>
    </div>
  );
}

export function ReportActions({ reportId, brandId, hidden }: { reportId: number; brandId: number; hidden: boolean }) {
  const router = useRouter();
  const { t } = useI18n();
  const act2 = async (body: object) => { await post(`/api/admin/brands/${brandId}`, body); router.refresh(); };
  return (
    <div className="flex gap-2">
      <button className="btn btn-ghost" onClick={() => act2({ status: hidden ? "live" : "hidden" })}>{hidden ? t.admin.unhide : t.admin.hide}</button>
      <button className="btn btn-ghost" onClick={() => act2({ closeReport: reportId })}>{t.admin.close}</button>
    </div>
  );
}

/** Takes a brand's page off the site, or puts it back. Hiding needs a second click. */
export function HideBrand({ id, hidden, words }: { id: number; hidden: boolean; words: { hide: string; sure: string; show: string } }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    if (!hidden && !sure) { setSure(true); return; }
    setBusy(true); setErr("");
    try { await post(`/api/admin/brands/${id}`, { status: hidden ? "live" : "hidden" }); router.refresh(); } catch (e) { setErr((e as Error).message); }
    setBusy(false); setSure(false);
  };
  return <><button type="button" disabled={busy} onClick={go} onBlur={() => setSure(false)} className={`btn btn-ghost !px-3 text-sm ${hidden ? "" : "!text-red-700"}`}>{hidden ? words.show : sure ? words.sure : words.hide}</button>{err && <span role="alert" className="text-sm text-red-700">{err}</span>}</>;
}
