"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

async function post(url: string, body: object) {
  const res = await fetch(url, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
}

export function ReviewDecision({ id }: { id: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const act = async (decision: string) => { await post(`/api/admin/reviews/${id}`, { decision }); router.refresh(); };
  return (
    <div className="flex gap-2">
      <button className="btn btn-primary" onClick={() => act("approved")}>{t.growth.publish}</button>
      <button className="btn btn-ghost !text-red-700" onClick={() => act("rejected")}>{t.growth.decline}</button>
    </div>
  );
}

/** Small admin forms that post their fields as JSON and refresh the page. */
export function AdminForm({ url, extra = {}, children, submit, className = "" }: { url: string; extra?: object; children: React.ReactNode; submit: string; className?: string }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className={className} onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      setBusy(true); setErr("");
      try { await post(url, { ...Object.fromEntries(new FormData(form)), ...extra }); form.reset(); router.refresh(); }
      catch (x) { setErr((x as Error).message); }
      setBusy(false);
    }}>
      {children}
      <button disabled={busy} className="btn btn-primary">{submit}</button>
      {err && <p role="alert" className="w-full text-sm text-red-700">{err}</p>}
    </form>
  );
}

export function AdminButton({ url, body, label, danger }: { url: string; body: object; label: string; danger?: boolean }) {
  const router = useRouter();
  return <button className={`btn btn-ghost !px-3 !py-1.5 text-sm ${danger ? "!text-red-700" : ""}`} onClick={async () => { await post(url, body); router.refresh(); }}>{label}</button>;
}
