"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { LOCALES, LOCALE_NAMES, type Locale } from "@/i18n/config";
import { PRINT_FORMATS, PRINT_SIZES, type PrintFormat, type PrintSay } from "@/lib/printFormats";

const WIDTH: Record<PrintFormat, string> = { poster: "max-w-[250px]", card: "max-w-[190px]", sticker: "max-w-[190px]" };

/** Poster, table card and stickers with the brand's QR code, as PDFs to print. */
export function PrintKit({ brandId, version, says }: { brandId: number; version: string; says: PrintSay[] }) {
  const { t, lang: ui } = useI18n();
  const p = t.print;
  const [lang, setLang] = useState<Locale>(ui);
  const [say, setSay] = useState<PrintSay>(says[0]);
  const src = (f: PrintFormat) => `/api/brands/${brandId}/print?format=${f}&say=${say}&lang=${lang}&v=${version}`;
  const chip = (on: boolean) => `min-h-10 rounded-full border px-4 py-1.5 text-left text-sm font-medium ${on ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`;

  return (
    <section id="print" className="card scroll-mt-24 p-5" data-testid="print-kit">
      <h3 className="font-display text-xl font-bold">{p.title}</h3>
      <p className="mt-1 max-w-2xl text-[15px] text-muted">{p.text}</p>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t.nav.language}>
        {LOCALES.map((l) => <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)} className={chip(l === lang)}>{LOCALE_NAMES[l]}</button>)}
      </div>
      {says.length > 1 && (
        <>
          <p id="print-say" className="mt-5 text-[15px] font-semibold">{p.sayLabel}</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="print-say">
            {says.map((s) => <button key={s} type="button" aria-pressed={s === say} onClick={() => setSay(s)} className={chip(s === say)}>{p.says[s]}</button>)}
          </div>
        </>
      )}
      <div className="mt-6 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
        {PRINT_FORMATS.map((f) => (
          <figure key={f} className="flex flex-col">
            <div className="flex items-center justify-center rounded-xl bg-paper p-5 sm:h-[400px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${src(f)}&preview`} alt={`${p.formats[f]}: ${p.says[say]}`} width={PRINT_SIZES[f].w * 4} height={PRINT_SIZES[f].h * 4} loading="lazy"
                className={`h-auto w-full ${WIDTH[f]} ${f === "sticker" ? "" : "shadow-[0_6px_24px_rgba(11,18,32,.14)]"}`} />
            </div>
            <figcaption className="mt-3 flex-1">
              <span className="block text-[15px] font-semibold">{p.formats[f]}</span>
              <span className="mt-1 block text-sm text-muted">{p.how[f]}</span>
            </figcaption>
            <a href={src(f)} download className="btn btn-primary mt-3 self-start">{p.download}<span className="sr-only">: {p.formats[f]}</span></a>
          </figure>
        ))}
      </div>
      <p className="mt-6 max-w-2xl text-sm text-muted">{p.tip}</p>
    </section>
  );
}
