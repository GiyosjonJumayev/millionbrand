"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

async function post(url: string, body: object) {
  const res = await fetch(url, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json()).error);
}

export function ReviewActions({ placementId }: { placementId: number }) {
  const router = useRouter();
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
      <label className="sr-only" htmlFor={`notes-${placementId}`}>Notes for the advertiser</label>
      <input id={`notes-${placementId}`} className="input" placeholder="Note to advertiser (required to reject)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex gap-2">
        <button disabled={busy} className="btn btn-primary flex-1" onClick={() => act("approved")}>Approve and publish</button>
        <button disabled={busy} className="btn btn-ghost flex-1 !text-red-700" onClick={() => act("rejected")}>Reject and refund</button>
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </div>
  );
}

export function BrandToggles({ brandId, verified, featured }: { brandId: number; verified: boolean; featured: boolean }) {
  const router = useRouter();
  const t = async (body: object) => { await post(`/api/admin/brands/${brandId}`, body); router.refresh(); };
  return (
    <div className="flex gap-3 py-1">
      <label className="flex items-center gap-1.5"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={verified} onChange={(e) => t({ verified: e.target.checked })} /> Verified</label>
      <label className="flex items-center gap-1.5"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={featured} onChange={(e) => t({ featured: e.target.checked })} /> Featured</label>
    </div>
  );
}

export function ReportActions({ reportId, brandId, hidden }: { reportId: number; brandId: number; hidden: boolean }) {
  const router = useRouter();
  const t = async (body: object) => { await post(`/api/admin/brands/${brandId}`, body); router.refresh(); };
  return (
    <div className="flex gap-2">
      <button className="btn btn-ghost" onClick={() => t({ status: hidden ? "live" : "hidden" })}>{hidden ? "Show brand again" : "Hide brand"}</button>
      <button className="btn btn-ghost" onClick={() => t({ closeReport: reportId })}>Close report</button>
    </div>
  );
}
