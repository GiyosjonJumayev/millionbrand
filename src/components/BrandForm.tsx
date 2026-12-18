"use client";

import { CATEGORIES } from "@/lib/config";

export type Item = { kind: "product" | "service"; name: string; description: string; price_text: string };
export type BrandDraft = {
  name: string; tagline: string; description: string; category: string; country: string; city: string;
  website: string; email: string; phone: string; address: string;
  socials: { instagram: string; telegram: string; facebook: string; linkedin: string };
  items: Item[];
  rights_confirmed: boolean;
};

export const emptyBrand = (): BrandDraft => ({
  name: "", tagline: "", description: "", category: "", country: "", city: "", website: "", email: "", phone: "", address: "",
  socials: { instagram: "", telegram: "", facebook: "", linkedin: "" },
  items: [{ kind: "product", name: "", description: "", price_text: "" }],
  rights_confirmed: false,
});

type Props = {
  value: BrandDraft;
  onChange: (v: BrandDraft) => void;
  logoPreview: string | null;
  onLogo: (file: File | null, dataUrl: string | null) => void;
  logoRequired?: boolean;
  showRights?: boolean;
};

/** Profile editor shared by the advertise flow and the dashboard. */
export function BrandForm({ value: v, onChange, logoPreview, onLogo, logoRequired, showRights = true }: Props) {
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
        <legend className="sr-only">Logo</legend>
        <div>
          <span className="label">Logo{logoRequired ? "" : " (optional)"}</span>
          <label htmlFor="bf-logo" className="grid aspect-square cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-line bg-paper text-center text-sm text-muted hover:border-brand-500">
            {logoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoPreview} alt="Your logo preview" className="h-full w-full bg-white object-contain" />
            ) : (
              <span className="px-3">Click to upload<br />PNG, JPG or WebP</span>
            )}
          </label>
          <input id="bf-logo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              if (!f) return onLogo(null, null);
              const r = new FileReader();
              r.onload = () => onLogo(f, String(r.result));
              r.readAsDataURL(f);
            }} />
        </div>
        <div className="space-y-4 text-[15px] text-muted">
          <p>Square logos work best. We place your logo on a white tile and scale it to fit your block. Minimum 64 × 64 pixels, maximum 3 MB.</p>
          <p>On small blocks people see your brand colour first, and your full logo when they zoom in. We pick the colour from your logo.</p>
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-display text-xl font-bold">Business</legend>
        {field("name", "Business name", { required: true, maxLength: 80 })}
        <div>
          <label className="label" htmlFor="bf-category">Category</label>
          <select id="bf-category" className="input" value={v.category} onChange={(e) => set("category", e.target.value)} required>
            <option value="">Choose a category</option>
            {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2">{field("tagline", "Tagline", { maxLength: 120, placeholder: "One line about what you do" })}</div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="bf-description">About your business</label>
          <textarea id="bf-description" rows={5} maxLength={3000} className="input" value={v.description} onChange={(e) => set("description", e.target.value)}
            placeholder="Who you are, what you offer, and why customers choose you." />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-display text-xl font-bold">Contact</legend>
        {field("website", "Website", { placeholder: "yourbrand.com", inputMode: "url" })}
        {field("email", "Email", { type: "email" })}
        {field("phone", "Phone", { type: "tel" })}
        {field("address", "Address or service area")}
        {field("country", "Country")}
        {field("city", "City")}
        {(["instagram", "telegram", "facebook", "linkedin"] as const).map((k) => (
          <div key={k}>
            <label className="label" htmlFor={`bf-s-${k}`}>{k[0].toUpperCase() + k.slice(1)} link</label>
            <input id={`bf-s-${k}`} className="input" inputMode="url" value={v.socials[k]} onChange={(e) => set("socials", { ...v.socials, [k]: e.target.value })} />
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend className="mb-3 font-display text-xl font-bold">Products and services</legend>
        <div className="space-y-3">
          {v.items.map((it, i) => (
            <div key={i} className="grid gap-3 rounded-xl bg-paper p-3 sm:grid-cols-[120px_minmax(0,1fr)_140px_auto]">
              <div>
                <label className="sr-only" htmlFor={`bf-i-kind-${i}`}>Type</label>
                <select id={`bf-i-kind-${i}`} className="input" value={it.kind} onChange={(e) => setItem(i, { kind: e.target.value as Item["kind"] })}>
                  <option value="product">Product</option><option value="service">Service</option>
                </select>
              </div>
              <div className="grid gap-2">
                <label className="sr-only" htmlFor={`bf-i-name-${i}`}>Name</label>
                <input id={`bf-i-name-${i}`} className="input" placeholder="Name" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                <label className="sr-only" htmlFor={`bf-i-desc-${i}`}>Short description</label>
                <input id={`bf-i-desc-${i}`} className="input" placeholder="Short description" value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} />
              </div>
              <div>
                <label className="sr-only" htmlFor={`bf-i-price-${i}`}>Price</label>
                <input id={`bf-i-price-${i}`} className="input" placeholder="Price (optional)" value={it.price_text} onChange={(e) => setItem(i, { price_text: e.target.value })} />
              </div>
              <button type="button" className="btn btn-ghost" aria-label={`Remove item ${i + 1}`} onClick={() => set("items", v.items.filter((_, k) => k !== i))}>Remove</button>
            </div>
          ))}
        </div>
        {v.items.length < 12 && (
          <button type="button" className="btn btn-ghost mt-3" onClick={() => set("items", [...v.items, { kind: "product", name: "", description: "", price_text: "" }])}>Add a product or service</button>
        )}
      </fieldset>

      {showRights && (
        <label className="flex items-start gap-3 rounded-xl border border-line p-4 text-[15px]">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-600" checked={v.rights_confirmed} onChange={(e) => set("rights_confirmed", e.target.checked)} />
          <span>I own this brand or have permission to advertise it, and I have the right to use this logo and content. I agree to the <a href="/legal#rules" target="_blank" className="font-semibold text-brand-600 underline">advertiser rules</a>.</span>
        </label>
      )}
    </div>
  );
}
