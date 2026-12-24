"use client";

import { useState, useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/client";
import { LOCALES, LOCALE_NAMES, type Locale } from "@/i18n/config";
import { SHARE_FORMATS, SHARE_SIZES, type ShareFormat } from "@/lib/shareFormats";
import { CopyField } from "./CopyField";

/** Phones can hand a picture straight to Instagram or Telegram; most computers can only save it. */
const canSendFiles = () => {
  try { return !!navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] }); } catch { return false; }
};
const never = () => () => {};

/** "We're on the wall" pictures and a caption, in each language, ready to post. */
export function ShareImages({ brandId, slug, version, captions }: { brandId: number; slug: string; version: string; captions: Record<string, string> }) {
  const { t, lang: ui } = useI18n();
  const p = t.posts;
  const [lang, setLang] = useState<Locale>(ui);
  const [busy, setBusy] = useState<ShareFormat | null>(null);
  const [failed, setFailed] = useState(false);
  const sends = useSyncExternalStore(never, canSendFiles, () => false);
  const src = (f: ShareFormat) => `/api/brands/${brandId}/share-image?format=${f}&lang=${lang}&v=${version}`;

  async function send(f: ShareFormat) {
    setBusy(f);
    setFailed(false);
    try {
      const res = await fetch(src(f));
      if (!res.ok) throw new Error("image");
      const file = new File([await res.blob()], `${slug}-${f}.png`, { type: "image/png" });
      await navigator.share({ files: [file], text: captions[lang] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true); // AbortError: closed by the user
    } finally {
      setBusy(null);
    }
  }

  return (
    <section id="posts" className="card scroll-mt-24 p-5" data-testid="share-images">
      <h3 className="font-display text-xl font-bold">{p.title}</h3>
      <p className="mt-1 max-w-2xl text-[15px] text-muted">{p.text}</p>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t.nav.language}>
        {LOCALES.map((l) => (
          <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)}
            className={`min-h-10 rounded-full border px-4 text-sm font-medium ${l === lang ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`}>{LOCALE_NAMES[l]}</button>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-[auto_auto_minmax(0,1fr)]">
        {SHARE_FORMATS.map((f) => (
          <figure key={f} className="flex flex-col">
            <figcaption className="mb-2 text-[15px] font-semibold">{p.formats[f]}</figcaption>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src(f)} alt={p.formats[f]} width={SHARE_SIZES[f].w} height={SHARE_SIZES[f].h} loading="lazy"
              className={`h-auto rounded-xl bg-paper ${f === "story" ? "w-44" : "w-full max-w-[313px] md:w-60 lg:w-[313px]"}`} />
            <div className="mt-3 flex flex-wrap gap-2">
              {sends && <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => send(f)}>{busy === f ? p.preparing : p.share}</button>}
              <a href={`${src(f)}&download`} download className={`btn ${sends ? "btn-ghost" : "btn-primary"}`}>{p.download}</a>
            </div>
          </figure>
        ))}
        <div>
          <h4 className="mb-2 text-[15px] font-semibold">{p.captionTitle}</h4>
          <CopyField key={lang} id="post-caption" value={captions[lang]} label={p.captionTitle} multiline prose />
          <p className="mt-2 text-sm text-muted">{p.captionTip}</p>
        </div>
      </div>
      <p role="status" className="text-sm font-medium text-red-700">{failed ? <span className="mt-3 block">{p.failed}</span> : ""}</p>
    </section>
  );
}
