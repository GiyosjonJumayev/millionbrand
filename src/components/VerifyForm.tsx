"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

export function VerifyForm({ brandId }: { brandId: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const tr = t.trust;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    const res = await fetch(`/api/brands/${brandId}/verification`, { method: "POST", body: new FormData(e.currentTarget) });
    if (res.ok) router.refresh();
    else { setError((await res.json().catch(() => ({}))).error ?? t.errors["Something went wrong. Please try again."]); setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      <div><label className="label" htmlFor="v-legal">{tr.legalName}</label><input id="v-legal" name="legal_name" required maxLength={160} className="input" placeholder={tr.legalNameHint} /></div>
      <div><label className="label" htmlFor="v-tax">{tr.taxId}</label><input id="v-tax" name="tax_id" required inputMode="numeric" maxLength={20} className="input" placeholder="123456789" /><p className="mt-1 text-sm text-muted">{tr.taxIdHint}</p></div>
      <div><label className="label" htmlFor="v-doc">{tr.document}</label><input id="v-doc" name="document" type="file" required accept="application/pdf,image/png,image/jpeg" className="input" /><p className="mt-1 text-sm text-muted">{tr.documentHint}</p></div>
      <p className="text-sm text-muted">{tr.privacy}</p>
      {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
      <button disabled={busy} className="btn btn-primary w-full">{busy ? t.auth.wait : tr.send}</button>
    </form>
  );
}
