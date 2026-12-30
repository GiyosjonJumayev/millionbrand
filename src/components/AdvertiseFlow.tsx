"use client";

import { useRef, useState } from "react";
import { LogoWall, type Rect, type WallHandle } from "./LogoWall";
import { BrandForm, emptyBrand, type BrandDraft } from "./BrandForm";
import { LogoCheck } from "./AiHelper";
import { QuickAccount } from "./QuickAccount";
import { CENTRE, PACKAGES, RESERVATION_MINUTES, centreOverlap, centsToUzs, money, priceCents, quoteCents, units } from "@/lib/config";
import { useI18n } from "@/i18n/client";
import { fill, INTL, num } from "@/i18n/config";

type Existing = { id: number; name: string; logo: string; status: string; hasLogo: boolean };

export type PriceInfo = { unitCents: number; until: number; left: number; next: number | null };
export type Start = { brandId?: number; zone?: "centre"; near?: { x: number; y: number } };

export function AdvertiseFlow({ initialPkg, brands, uzsRate, price, start = {}, ai = false, guest = false, telegram = false, transferFrom = 0 }: { initialPkg: string; brands: Existing[]; uzsRate: number; price: PriceInfo; start?: Start; ai?: boolean; guest?: boolean; telegram?: boolean; transferFrom?: number }) {
  const wall = useRef<WallHandle>(null);
  const { lang, t, href } = useI18n();
  const [isGuest, setIsGuest] = useState(guest);
  const a = t.advertise;
  const m = (c: number) => money(c, INTL[lang]);
  const startPkg = PACKAGES.find((p) => p.id === initialPkg) ?? (initialPkg === "free" ? null : PACKAGES[3]);
  const [step, setStep] = useState(0);
  const [pkg, setPkg] = useState<string>(startPkg?.id ?? "free");
  const [size, setSize] = useState({ w: startPkg?.w ?? 12, h: startPkg?.h ?? 8 });
  const [sel, setSel] = useState<{ r: Rect; free: boolean } | null>(null);
  const [brandId, setBrandId] = useState<number | "new">(brands.find((b) => b.id === start.brandId)?.id ?? brands[0]?.id ?? "new");
  const [draft, setDraft] = useState<BrandDraft>(() => emptyBrand(lang));
  const [logo, setLogo] = useState<{ file: File | null; url: string | null }>({ file: null, url: null });
  // A claimed starter page has no logo yet, and the wall is made of them.
  const [newLogo, setNewLogo] = useState<{ file: File; url: string } | null>(null);
  const [logoRights, setLogoRights] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const cost = sel ? quoteCents(sel.r, price.unitCents) : priceCents(size.w, size.h, price.unitCents);
  const inCentre = sel ? centreOverlap(sel.r) : 0;
  const chosenExisting = typeof brandId === "number" ? brands.find((b) => b.id === brandId) : undefined;
  const needsLogo = !!chosenExisting && !chosenExisting.hasLogo;
  const previewLogo = chosenExisting ? (needsLogo && newLogo?.url) || chosenExisting.logo : logo.url;

  function choosePkg(id: string) {
    setPkg(id);
    const p = PACKAGES.find((x) => x.id === id);
    if (p) setSize({ w: p.w, h: p.h });
    setSel(null);
  }

  async function findSpot(zone: "standard" | "centre" = "standard") {
    setError("");
    const near = start.near ? `&cx=${start.near.x}&cy=${start.near.y}` : "";
    const res = await fetch(`/api/wall/suggest?w=${size.w}&h=${size.h}&zone=${zone}${zone === "standard" ? near : ""}`);
    const json = await res.json();
    if (!res.ok) return setError(json.error);
    setSel({ r: json, free: true });
    wall.current?.flyTo(json);
  }

  function nextFromSpace() {
    setError("");
    if (!sel) return setError(a.needSpot);
    if (!sel.free) return setError(a.pickWhite);
    setStep(1);
    window.scrollTo({ top: 0 });
  }

  function nextFromBrand() {
    setError("");
    if (brandId === "new") {
      if (!logo.file) return setError(a.needLogo);
      if (draft.name.trim().length < 2) return setError(a.needName);
      if (!draft.category) return setError(a.needCategory);
      if (!draft.rights_confirmed) return setError(a.needRights);
    } else if (needsLogo) {
      if (!newLogo) return setError(a.needLogo);
      if (!logoRights) return setError(a.needRights);
    }
    setStep(2);
    window.scrollTo({ top: 0 });
  }

  async function pay() {
    if (!sel) return;
    setBusy(true);
    setError("");
    try {
      let id = brandId;
      if (id === "new") {
        const fd = new FormData();
        fd.set("data", JSON.stringify(draft));
        if (logo.file) fd.set("logo", logo.file);
        const res = await fetch("/api/brands", { method: "POST", body: fd });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        id = json.id as number;
        setBrandId(id); // so a retry doesn't create the brand twice
      } else if (needsLogo && newLogo) {
        const fd = new FormData();
        fd.set("logo", newLogo.file);
        fd.set("rights", "1");
        const res = await fetch(`/api/brands/${id}/logo`, { method: "POST", body: fd });
        if (!res.ok) throw new Error((await res.json()).error);
      }
      const res = await fetch("/api/orders", { method: "POST", body: JSON.stringify({ brandId: id, lang, ...sel.r }) });
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 409) { setStep(0); setSel(null); wall.current?.reload(); }
        throw new Error(json.error);
      }
      window.location.href = json.checkoutUrl;
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="wrap py-8">
      <ol className="flex flex-wrap gap-x-6 gap-y-2" aria-label={a.stepsLabel}>
        {a.steps.map((s, i) => (
          <li key={s} className={`flex items-center gap-2 text-[15px] font-semibold ${i === step ? "text-ink" : i < step ? "text-brand-600" : "text-muted"}`} aria-current={i === step ? "step" : undefined}>
            <span className={`grid h-7 w-7 place-items-center rounded-full text-sm ${i <= step ? "bg-brand-600 text-white" : "bg-paper"}`}>{i < step ? "✓" : i + 1}</span>
            {i < step ? <button className="hover:underline" onClick={() => setStep(i)}>{s}</button> : s}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="space-y-5">
            <div>
              <h1 className="font-display text-[clamp(28px,3.4vw,40px)] font-extrabold leading-[1.05]">{a.chooseTitle}</h1>
              <p className="mt-2 text-muted">{a.chooseLead}</p>
            </div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={a.pkgLabel}>
              {PACKAGES.map((p) => (
                <button key={p.id} role="radio" aria-checked={pkg === p.id} onClick={() => choosePkg(p.id)}
                  className={`rounded-xl border p-3 text-left ${pkg === p.id ? "border-brand-600 bg-brand-50 ring-2 ring-brand-600" : "border-line hover:border-brand-200"}`}>
                  <span className="block font-semibold">{(t.packages as Record<string, string[]>)[p.id]?.[0] ?? p.name}</span>
                  <span className="block text-sm text-muted">{p.w} × {p.h} · {m(priceCents(p.w, p.h, price.unitCents))}</span>
                </button>
              ))}
              <button role="radio" aria-checked={pkg === "free"} onClick={() => { setPkg("free"); setSel(null); }}
                className={`rounded-xl border p-3 text-left ${pkg === "free" ? "border-brand-600 bg-brand-50 ring-2 ring-brand-600" : "border-line hover:border-brand-200"}`}>
                <span className="block font-semibold">{t.packages.custom[0]}</span><span className="block text-sm text-muted">{t.packages.custom[1]}</span>
              </button>
            </div>
            {pkg === "free" && (
              <div className="grid grid-cols-2 gap-3">
                {(["w", "h"] as const).map((k) => (
                  <div key={k}>
                    <label className="label" htmlFor={`size-${k}`}>{k === "w" ? a.width : a.height}</label>
                    <input id={`size-${k}`} type="number" min={1} max={200} className="input" value={size[k]}
                      onChange={(e) => { setSize({ ...size, [k]: Math.max(1, Math.min(200, Math.round(Number(e.target.value) || 1))) }); setSel(null); }} />
                  </div>
                ))}
              </div>
            )}
            <div className="rounded-2xl bg-ink p-5 text-white">
              <div className="flex items-baseline justify-between">
                <span className="text-white/70">{fill(a.units, { n: num(units(size.w, size.h), lang) })}</span>
                <span className="font-display text-3xl font-extrabold">{m(cost)}</span>
              </div>
              <p className="text-right text-sm text-white/60">{fill(t.pay.approx, { amount: num(centsToUzs(cost, uzsRate), lang) })}</p>
              <p className="mt-1 text-sm text-white/60">{fill(a.sizeNote, { w: size.w, h: size.h, price: m(price.unitCents) })}</p>
              {inCentre > 0 && <p className="mt-1 text-sm text-sun">{fill(t.growth.centreNote, { n: num(inCentre, lang), x: CENTRE.multiplier })}</p>}
              <p className="mt-2 border-t border-white/10 pt-2 text-xs text-white/60" data-testid="price-step">
                {fill(price.next ? t.growth.stepNote : t.growth.stepLast, { price: m(price.unitCents), until: num(price.until, lang), left: num(price.left, lang), next: price.next ? m(price.next) : "" })}
              </p>
              {sel && (
                <p className={`mt-3 text-[15px] ${sel.free ? "text-sun" : "text-red-300"}`}>
                  {sel.free ? fill(a.chosen, { x: sel.r.x, y: sel.r.y }) : a.overlaps}
                </p>
              )}
            </div>
            <div className="grid gap-2">
              <button className="btn btn-ghost" onClick={() => findSpot(start.zone ?? "standard")}>{start.zone === "centre" ? t.growth.findCentre : a.findSpot}</button>
              {start.zone !== "centre" && <button className="btn btn-ghost text-sm" onClick={() => findSpot("centre")}>{fill(t.growth.findCentreAlt, { x: CENTRE.multiplier })}</button>}
              <button className="btn btn-primary" onClick={nextFromSpace}>{a.continue}</button>
            </div>
            {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
          </div>
          <LogoWall ref={wall} mode="select" size={size} selection={sel?.r ?? null} previewLogo={previewLogo}
            onSelect={(r, free) => { setSel({ r, free }); setError(""); }}
            className="h-[70vh] min-h-[440px] rounded-2xl border border-line bg-paper" initialSpan={220} />
        </div>
      )}

      {step === 1 && (
        <div className="mx-auto mt-6 max-w-3xl">
          <h1 className="font-display text-[clamp(28px,3.4vw,40px)] font-extrabold leading-[1.05]">{a.brandTitle}</h1>
          <p className="mt-2 text-muted">{a.brandLead}</p>
          {brands.length > 0 && (
            <div className="mt-6">
              <label className="label" htmlFor="which-brand">{a.which}</label>
              <select id="which-brand" className="input" value={String(brandId)} onChange={(e) => setBrandId(e.target.value === "new" ? "new" : Number(e.target.value))}>
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                <option value="new">{a.newBrand}</option>
              </select>
            </div>
          )}
          {needsLogo && (
            <div className="card mt-6 flex flex-wrap items-start gap-5 p-5" data-testid="logo-needed">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewLogo!} alt="" className="h-24 w-24 rounded-xl border border-line object-contain" />
              <div className="min-w-0 flex-1 basis-64 space-y-3">
                <label className="label" htmlFor="claimed-logo">{t.listings.logoNeeded}</label>
                <input id="claimed-logo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="block w-full text-[15px] file:mr-3 file:cursor-pointer file:rounded-xl file:border file:border-line file:bg-white file:px-4 file:py-2.5 file:font-semibold hover:file:bg-brand-50"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    setNewLogo(file ? { file, url: URL.createObjectURL(file) } : null);
                    setError("");
                  }} />
                <label className="flex items-start gap-3 text-[15px]"><input type="checkbox" checked={logoRights} onChange={(e) => setLogoRights(e.target.checked)} className="mt-0.5 h-5 w-5 accent-brand-600" /> {t.listings.logoRights}</label>
              </div>
            </div>
          )}
          {brandId === "new" && (
            <div className="mt-6">
              <BrandForm value={draft} onChange={setDraft} logoPreview={logo.url} onLogo={(file, url) => setLogo({ file, url })} logoRequired ai={ai && !isGuest}
                logoExtra={ai && !isGuest && logo.file ? <LogoCheck key={logo.url ?? ""} file={logo.file} size={sel?.r ?? size} /> : undefined} />
            </div>
          )}
          {error && <p role="alert" className="mt-4 text-[15px] text-red-700">{error}</p>}
          <div className="mt-8 flex justify-between gap-3">
            <button className="btn btn-ghost" onClick={() => setStep(0)}>{a.back}</button>
            <button className="btn btn-primary" onClick={nextFromBrand}>{a.preview}</button>
          </div>
        </div>
      )}

      {step === 2 && sel && (
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">
            <h1 className="font-display text-[clamp(28px,3.4vw,40px)] font-extrabold leading-[1.05]">{a.payTitle}</h1>
            <p className="mt-2 text-muted">{a.payLead}</p>
            <LogoWall ref={wall} mode="select" size={size} selection={sel.r} previewLogo={previewLogo} onSelect={() => {}} focus={sel.r}
              className="mt-4 h-[52vh] min-h-[360px] rounded-2xl border border-line bg-paper" initialSpan={Math.max(36, sel.r.w * 6)} />
          </div>
          <aside className="space-y-4">
            <div className="card p-5">
              <div className="flex items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {previewLogo && <img src={previewLogo} alt="" className="h-16 w-16 rounded-xl border border-line object-contain" />}
                <div className="min-w-0">
                  <div className="truncate font-display text-xl font-bold">{chosenExisting?.name ?? draft.name}</div>
                  {!chosenExisting && <div className="text-sm text-muted">{(t.categories as Record<string, string>)[draft.category] ?? ""}{draft.city ? ` · ${draft.city}` : ""}</div>}
                </div>
              </div>
              {!chosenExisting && draft.tagline && <p className="mt-3 text-[15px]">{draft.tagline}</p>}
            </div>
            <div className="card p-5">
              <dl className="space-y-2 text-[15px]">
                <div className="flex justify-between"><dt className="text-muted">{a.size}</dt><dd>{fill(a.sizeVal, { w: sel.r.w, h: sel.r.h })}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">{a.position}</dt><dd>{fill(a.positionVal, { x: sel.r.x, y: sel.r.y })}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">{a.perUnit}</dt><dd>{m(price.unitCents)}{inCentre > 0 ? ` · ${t.growth.centre} ${m(price.unitCents * CENTRE.multiplier)}` : ""}</dd></div>
                <div className="flex justify-between border-t border-line pt-3 text-lg font-bold"><dt>{a.total}</dt><dd>{m(cost)}</dd></div>
                <div className="flex justify-between text-sm text-muted"><dt /><dd>{fill(t.pay.approx, { amount: num(centsToUzs(cost, uzsRate), lang) })}</dd></div>
              </dl>
              <p className="mt-3 text-sm text-muted">{fill(a.holdNote, { m: RESERVATION_MINUTES })}</p>
              {transferFrom > 0 && cost >= transferFrom * 100 && <p className="mt-2 text-sm text-muted">{t.bank.planNote}</p>}
              {error && <p role="alert" className="mt-3 text-[15px] text-red-700">{error}</p>}
              {!isGuest && <button disabled={busy} className="btn btn-primary mt-4 w-full text-lg" onClick={pay}>{busy ? a.holding : fill(a.pay, { price: m(cost) })}</button>}
              <button className="btn mt-2 w-full text-muted" onClick={() => setStep(1)}>{a.back}</button>
            </div>
            {isGuest && <QuickAccount telegram={telegram} next={href(`/advertise?pkg=${pkg}`)} onDone={() => { setIsGuest(false); pay(); }} />}
          </aside>
        </div>
      )}
    </div>
  );
}
