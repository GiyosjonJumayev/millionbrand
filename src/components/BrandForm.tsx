"use client";

import { CATEGORIES } from "@/lib/config";
import { useI18n } from "@/i18n/client";
import { fill, LOCALES, LOCALE_NAMES, type Locale } from "@/i18n/config";
import { AiWrite } from "./AiHelper";
import { NameCheck } from "./NameCheck";

type Tr<F extends string> = Partial<Record<Locale, Partial<Record<F, string>>>>;
export type Item = { kind: "product" | "service"; name: string; description: string; price_text: string; i18n?: Tr<"name" | "description"> };
export type BrandDraft = {
  name: string; tagline: string; description: string; category: string; country: string; city: string;
  website: string; email: string; phone: string; address: string;
  socials: { instagram: string; telegram: string; facebook: string; linkedin: string };
  items: Item[];
  main_lang: Locale;
  i18n: Tr<"tagline" | "description">;
  rights_confirmed: boolean;
  auto_translate?: boolean;
};

export const emptyBrand = (lang: Locale = "uz"): BrandDraft => ({
  name: "", tagline: "", description: "", category: "", country: "", city: "", website: "", email: "", phone: "", address: "",
  socials: { instagram: "", telegram: "", facebook: "", linkedin: "" },
  items: [{ kind: "product", name: "", description: "", price_text: "" }],
  main_lang: lang, i18n: {},
  rights_confirmed: false,
});

/** Saves a new brand and gives its id. Nobody else sees it until it has an approved spot. */
export async function createBrand(draft: BrandDraft, logo: File | null): Promise<number> {
  const fd = new FormData();
  fd.set("data", JSON.stringify(draft));
  if (logo) fd.set("logo", logo);
  const res = await fetch("/api/brands", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error);
  return json.id;
}

type Props = {
  value: BrandDraft;
  onChange: (v: BrandDraft) => void;
  logoPreview: string | null;
  onLogo: (file: File | null, dataUrl: string | null) => void;
  logoRequired?: boolean;
  showRights?: boolean;
  /** In the dashboard, products and services live in the catalog tab instead. */
  catalogHref?: string;
  /** Automatic translation is set up on this server: show the switch and the machine's texts as hints. */
  ai?: boolean;
  autoTr?: Tr<"tagline" | "description">;
  /** Shown under the logo picker (the AI logo check). */
  logoExtra?: React.ReactNode;
  /** The name already checked, so editing a page doesn't ask about it again. */
  savedName?: string;
};

/** Profile editor shared by the advertise flow and the dashboard. */
export function BrandForm({ value: v, onChange, logoPreview, onLogo, logoRequired, showRights = true, catalogHref, ai, autoTr, logoExtra, savedName = "" }: Props) {
  const { t, href } = useI18n();
  const f = t.form;
  const others = LOCALES.filter((l) => l !== v.main_lang);
  const setTr = (l: Locale, k: "tagline" | "description", val: string) => set("i18n", { ...v.i18n, [l]: { ...v.i18n[l], [k]: val } });
  const setItemTr = (i: number, l: Locale, k: "name" | "description", val: string) =>
    setItem(i, { i18n: { ...v.items[i].i18n, [l]: { ...v.items[i].i18n?.[l], [k]: val } } });
  const set = <K extends keyof BrandDraft>(k: K, val: BrandDraft[K]) => onChange({ ...v, [k]: val });
  const setItem = (i: number, patch: Partial<Item>) => set("items", v.items.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  const field = (k: "name" | "tagline" | "website" | "email" | "phone" | "country" | "city" | "address", label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label" htmlFor={`bf-${k}`}>{label}</label>
      <input id={`bf-${k}`} className="input" value={v[k]} onChange={(e) => set(k, e.target.value)} {...extra} />
    </div>
  );

  return (
    <div className="space-y-8">
      <fieldset className="grid gap-5 sm:grid-cols-[160px_minmax(0,1fr)]">
        <legend className="sr-only">{f.logo}</legend>
        <div>
          <span className="label">{f.logo}{logoRequired ? "" : ` ${f.optional}`}</span>
          <label htmlFor="bf-logo" className="grid aspect-square cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-line bg-paper text-center text-sm text-muted hover:border-brand-500">
            {logoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoPreview} alt={f.logoAlt} className="h-full w-full bg-white object-contain" />
            ) : (
              <span className="px-3">{f.upload}<br />{f.formats}</span>
            )}
          </label>
          <input id="bf-logo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              if (!file) return onLogo(null, null);
              const r = new FileReader();
              r.onload = () => onLogo(file, String(r.result));
              r.readAsDataURL(file);
            }} />
        </div>
        <div className="space-y-4 text-[15px] text-muted">
          <p>{f.logoHelp1}</p>
          <p>{f.logoHelp2}</p>
        </div>
        {logoExtra && <div className="sm:col-span-2">{logoExtra}</div>}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-display text-xl font-bold">{f.business}</legend>
        <div>
          {field("name", f.name, { required: true, maxLength: 80 })}
          <NameCheck name={v.name} saved={savedName} />
        </div>
        <div>
          <label className="label" htmlFor="bf-category">{f.category}</label>
          <select id="bf-category" className="input" value={v.category} onChange={(e) => set("category", e.target.value)} required>
            <option value="">{f.chooseCategory}</option>
            {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{(t.categories as Record<string, string>)[c.slug]}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="bf-main-lang">{f.mainLang}</label>
          <select id="bf-main-lang" className="input" value={v.main_lang} onChange={(e) => set("main_lang", e.target.value as Locale)}>
            {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2">{field("tagline", f.tagline, { maxLength: 120, placeholder: f.taglinePh })}</div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="bf-description">{f.about}</label>
          <textarea id="bf-description" rows={5} maxLength={3000} className="input" value={v.description} onChange={(e) => set("description", e.target.value)}
            placeholder={f.aboutPh} />
          {ai && <AiWrite draft={v} onUse={(tagline, description) => onChange({ ...v, tagline, description })} />}
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-display text-xl font-bold">{f.contact}</legend>
        {field("website", f.website, { placeholder: "yourbrand.com", inputMode: "url" })}
        {field("email", f.email, { type: "email" })}
        {field("phone", f.phone, { type: "tel" })}
        {field("address", f.address)}
        {field("country", f.country, { list: "bf-countries", autoComplete: "country-name" })}
        <datalist id="bf-countries">{["Uzbekistan", "Kazakhstan", "Kyrgyzstan", "Turkey"].map((c) => <option key={c} value={c} />)}</datalist>
        {field("city", f.city)}
        {(["instagram", "telegram", "facebook", "linkedin"] as const).map((k) => (
          <div key={k}>
            <label className="label" htmlFor={`bf-s-${k}`}>{fill(f.social, { name: k[0].toUpperCase() + k.slice(1) })}</label>
            <input id={`bf-s-${k}`} className="input" inputMode="url" value={v.socials[k]} onChange={(e) => set("socials", { ...v.socials, [k]: e.target.value })} />
          </div>
        ))}
      </fieldset>

      {catalogHref ? (
        <fieldset>
          <legend className="mb-3 font-display text-xl font-bold">{f.items}</legend>
          <a href={catalogHref} className="card flex items-center justify-between gap-3 p-4 hover:border-brand-200" data-testid="to-catalog">
            <span><span className="block font-semibold">{t.catalog.manage}</span><span className="block text-[15px] text-muted">{t.catalog.manageLead}</span></span>
            <span aria-hidden="true" className="text-brand-600">→</span>
          </a>
        </fieldset>
      ) : (
      <fieldset>
        <legend className="mb-3 font-display text-xl font-bold">{f.items}</legend>
        <div className="space-y-3">
          {v.items.map((it, i) => (
            <div key={i} className="grid gap-3 rounded-xl bg-paper p-3 sm:grid-cols-[120px_minmax(0,1fr)_140px_auto]">
              <div>
                <label className="sr-only" htmlFor={`bf-i-kind-${i}`}>{f.type}</label>
                <select id={`bf-i-kind-${i}`} className="input" value={it.kind} onChange={(e) => setItem(i, { kind: e.target.value as Item["kind"] })}>
                  <option value="product">{f.product}</option><option value="service">{f.service}</option>
                </select>
              </div>
              <div className="grid gap-2">
                <label className="sr-only" htmlFor={`bf-i-name-${i}`}>{f.itemName}</label>
                <input id={`bf-i-name-${i}`} className="input" placeholder={f.itemName} value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                <label className="sr-only" htmlFor={`bf-i-desc-${i}`}>{f.itemDesc}</label>
                <input id={`bf-i-desc-${i}`} className="input" placeholder={f.itemDesc} value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} />
              </div>
              <div>
                <label className="sr-only" htmlFor={`bf-i-price-${i}`}>{f.price}</label>
                <input id={`bf-i-price-${i}`} className="input" placeholder={f.price} value={it.price_text} onChange={(e) => setItem(i, { price_text: e.target.value })} />
              </div>
              <button type="button" className="btn btn-ghost" aria-label={fill(f.removeItem, { n: i + 1 })} onClick={() => set("items", v.items.filter((_, k) => k !== i))}>{f.remove}</button>
            </div>
          ))}
        </div>
        {v.items.length < 12 && (
          <button type="button" className="btn btn-ghost mt-3" onClick={() => set("items", [...v.items, { kind: "product", name: "", description: "", price_text: "" }])}>{f.addItem}</button>
        )}
      </fieldset>
      )}

      <fieldset>
        <legend className="mb-1 font-display text-xl font-bold">{f.translations}</legend>
        <p className="mb-4 text-[15px] text-muted">{f.translationsLead}</p>
        {ai && (
          <label className="mb-4 flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 text-[15px]">
            <input type="checkbox" data-testid="auto-translate" className="mt-1 h-5 w-5 accent-brand-600" checked={v.auto_translate !== false} onChange={(e) => set("auto_translate", e.target.checked)} />
            <span><b>{t.ai.autoLabel}</b><br /><span className="text-muted">{fill(t.ai.autoHint, { langs: others.map((l) => LOCALE_NAMES[l]).join(", ") })}</span></span>
          </label>
        )}
        <div className="space-y-4">
          {others.map((l) => (
            <details key={l} className="rounded-xl border border-line p-4" open={!!v.i18n[l]?.tagline || !!v.i18n[l]?.description}>
              <summary className="cursor-pointer font-semibold">{fill(f.inLang, { lang: LOCALE_NAMES[l] })}</summary>
              <div className="mt-4 grid gap-3">
                <div>
                  <label className="label" htmlFor={`bf-tr-${l}-tagline`}>{f.tagline}</label>
                  <input id={`bf-tr-${l}-tagline`} lang={l} className="input" maxLength={120} value={v.i18n[l]?.tagline ?? ""} placeholder={autoTr?.[l]?.tagline} onChange={(e) => setTr(l, "tagline", e.target.value)} />
                </div>
                <div>
                  <label className="label" htmlFor={`bf-tr-${l}-description`}>{f.about}</label>
                  <textarea id={`bf-tr-${l}-description`} lang={l} rows={4} maxLength={3000} className="input" value={v.i18n[l]?.description ?? ""} placeholder={autoTr?.[l]?.description} onChange={(e) => setTr(l, "description", e.target.value)} />
                </div>
                {v.items.map((it, i) => it.name && (
                  <div key={i} className="grid gap-2 rounded-lg bg-paper p-3 sm:grid-cols-2">
                    <div className="text-sm text-muted sm:col-span-2">{it.name}</div>
                    <label className="sr-only" htmlFor={`bf-tr-${l}-i${i}-name`}>{f.itemName}</label>
                    <input id={`bf-tr-${l}-i${i}-name`} lang={l} className="input" placeholder={f.itemName} maxLength={80} value={it.i18n?.[l]?.name ?? ""} onChange={(e) => setItemTr(i, l, "name", e.target.value)} />
                    <label className="sr-only" htmlFor={`bf-tr-${l}-i${i}-desc`}>{f.itemDesc}</label>
                    <input id={`bf-tr-${l}-i${i}-desc`} lang={l} className="input" placeholder={f.itemDesc} maxLength={300} value={it.i18n?.[l]?.description ?? ""} onChange={(e) => setItemTr(i, l, "description", e.target.value)} />
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>
      </fieldset>

      {showRights && (
        <label className="flex items-start gap-3 rounded-xl border border-line p-4 text-[15px]">
          <input type="checkbox" data-testid="rights" className="mt-1 h-5 w-5 accent-brand-600" checked={v.rights_confirmed} onChange={(e) => set("rights_confirmed", e.target.checked)} />
          <span>{f.rights} <a href={href("/legal#rules")} target="_blank" className="font-semibold text-brand-600 underline">{f.rulesLink}</a>.</span>
        </label>
      )}
    </div>
  );
}
