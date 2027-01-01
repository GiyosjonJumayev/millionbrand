"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { BrandForm, createBrand, emptyBrand, type BrandDraft } from "./BrandForm";

/** Adds a brand without buying anything yet, then opens its page editor. */
export function NewBrand({ words, ai }: { words: { save: string; saving: string }; ai: boolean }) {
  const { lang, t, href } = useI18n();
  const router = useRouter();
  const a = t.advertise;
  const [draft, setDraft] = useState<BrandDraft>(() => emptyBrand(lang));
  const [logo, setLogo] = useState<{ file: File | null; url: string | null }>({ file: null, url: null });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setError("");
    if (!logo.file) return setError(a.needLogo);
    if (draft.name.trim().length < 2) return setError(a.needName);
    if (!draft.category) return setError(a.needCategory);
    if (!draft.rights_confirmed) return setError(a.needRights);
    setBusy(true);
    try {
      const id = await createBrand(draft, logo.file);
      router.push(href(`/dashboard/brand/${id}/site`));
      router.refresh();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }

  return (
    <div className="mt-6">
      <BrandForm value={draft} onChange={setDraft} logoPreview={logo.url} onLogo={(file, url) => setLogo({ file, url })} logoRequired ai={ai} />
      {error && <p role="alert" className="mt-4 text-[15px] text-red-700">{error}</p>}
      <button type="button" disabled={busy} onClick={save} className="btn btn-primary mt-6 text-lg max-sm:w-full" data-testid="save-brand">{busy ? words.saving : words.save}</button>
    </div>
  );
}
