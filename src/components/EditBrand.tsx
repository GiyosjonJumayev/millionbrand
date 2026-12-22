"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { BrandForm, type BrandDraft } from "./BrandForm";

export function EditBrand({ id, slug, initial, logo }: { id: number; slug: string; initial: BrandDraft; logo: string }) {
  const router = useRouter();
  const { t, href } = useI18n();
  const [v, setV] = useState(initial);
  const [file, setFile] = useState<{ file: File | null; url: string | null }>({ file: null, url: logo });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const fd = new FormData();
    // Items are edited in the catalog tab, so the profile form never sends them.
    const { items: _items, ...rest } = v;
    void _items;
    fd.set("data", JSON.stringify(rest));
    if (file.file) fd.set("logo", file.file);
    const res = await fetch(`/api/brands/${id}`, { method: "PATCH", body: fd });
    setBusy(false);
    if (res.ok) { setMsg({ ok: true, text: t.edit.saved }); router.refresh(); }
    else setMsg({ ok: false, text: (await res.json()).error });
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(t.edit.title, { name: initial.name })}</h1>
        <Link href={href(`/b/${slug}`)} className="font-semibold text-brand-600 hover:underline">{t.edit.view}</Link>
      </div>
      <div className="mt-8">
        <BrandForm value={v} onChange={setV} logoPreview={file.url} onLogo={(f, url) => setFile({ file: f, url })} showRights={false} catalogHref={href(`/dashboard/brand/${id}/catalog`)} />
      </div>
      <div className="sticky bottom-0 mt-8 flex items-center gap-4 border-t border-line bg-white py-4">
        <button disabled={busy} className="btn btn-primary">{busy ? t.edit.saving : t.edit.save}</button>
        {msg && <p role="status" className={msg.ok ? "text-emerald-700" : "text-red-700"}>{msg.text}</p>}
      </div>
    </form>
  );
}
