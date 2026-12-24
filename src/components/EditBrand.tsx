"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill, LOCALE_NAMES, type Locale } from "@/i18n/config";
import { BrandForm, type BrandDraft } from "./BrandForm";
import { LogoCheck } from "./AiHelper";

type Tr = Parameters<typeof BrandForm>[0]["autoTr"];

export function EditBrand({ id, slug, initial, rev: opened, logo, ai, autoTr }: { id: number; rev: number; slug: string; initial: BrandDraft; logo: string; ai?: boolean; autoTr?: Tr }) {
  const router = useRouter();
  const { t, href } = useI18n();
  const [v, setV] = useState(initial);
  const rev = useRef(opened);
  const [file, setFile] = useState<{ file: File | null; url: string | null }>({ file: null, url: logo });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [trMsg, setTrMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Brings the other languages up to date right after a save, and says so.
  async function translate() {
    setTrMsg({ ok: true, text: t.ai.translating });
    const res = await fetch(`/api/brands/${id}/translate`, { method: "POST" }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { setTrMsg({ ok: false, text: j.error ?? t.ai.translateFailed }); return; }
    if (!j.on) { setTrMsg(null); return; }
    setTrMsg({ ok: true, text: fill(t.ai.translated, { langs: (j.langs as string[]).map((l) => LOCALE_NAMES[l as Locale] ?? l).join(", ") }) });
    router.refresh();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const fd = new FormData();
    // Items are edited in the catalog tab, so the profile form never sends them.
    const { items: _items, ...rest } = v;
    void _items;
    if (!ai) delete rest.auto_translate;
    fd.set("data", JSON.stringify({ ...rest, rev: rev.current }));
    if (file.file) fd.set("logo", file.file);
    const res = await fetch(`/api/brands/${id}`, { method: "PATCH", body: fd });
    setBusy(false);
    if (res.ok) { const j = await res.json().catch(() => ({})); rev.current = j.rev ?? rev.current; setMsg({ ok: true, text: j.waiting ? t.safety.savedWaiting : t.edit.saved }); setFile((x) => ({ ...x, file: null })); router.refresh(); if (ai && v.auto_translate !== false) void translate(); }
    else setMsg({ ok: false, text: (await res.json()).error });
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(t.edit.title, { name: initial.name })}</h1>
        <Link href={href(`/b/${slug}`)} className="font-semibold text-brand-600 hover:underline">{t.edit.view}</Link>
      </div>
      <div className="mt-8">
        <BrandForm value={v} onChange={setV} logoPreview={file.url} onLogo={(f, url) => setFile({ file: f, url })} showRights={false} savedName={initial.name} catalogHref={href(`/dashboard/brand/${id}/catalog`)} ai={ai} autoTr={autoTr}
          logoExtra={ai ? <LogoCheck key={file.file ? "new" : "old"} brandId={id} file={file.file} /> : undefined} />
      </div>
      <div className="sticky bottom-0 mt-8 flex items-center gap-4 border-t border-line bg-white py-4">
        <button disabled={busy} className="btn btn-primary">{busy ? t.edit.saving : t.edit.save}</button>
        {msg && <p role="status" className={msg.ok ? "text-emerald-700" : "text-red-700"}>{msg.text}</p>}
        {trMsg && <p data-testid="translate-status" aria-live="polite" className={`text-sm ${trMsg.ok ? "text-muted" : "text-red-700"}`}>{trMsg.text}</p>}
      </div>
    </form>
  );
}
