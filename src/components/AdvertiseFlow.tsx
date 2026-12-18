"use client";

import { useRef, useState } from "react";
import { LogoWall, type Rect, type WallHandle } from "./LogoWall";
import { BrandForm, emptyBrand, type BrandDraft } from "./BrandForm";
import { PACKAGES, RESERVATION_MINUTES, money, priceCents, units, categoryName } from "@/lib/config";

type Existing = { id: number; name: string; logo: string; status: string };
const STEPS = ["Choose your space", "Your brand", "Preview and pay"];

export function AdvertiseFlow({ initialPkg, brands }: { initialPkg: string; brands: Existing[] }) {
  const wall = useRef<WallHandle>(null);
  const startPkg = PACKAGES.find((p) => p.id === initialPkg) ?? (initialPkg === "free" ? null : PACKAGES[3]);
  const [step, setStep] = useState(0);
  const [pkg, setPkg] = useState<string>(startPkg?.id ?? "free");
  const [size, setSize] = useState({ w: startPkg?.w ?? 12, h: startPkg?.h ?? 8 });
  const [sel, setSel] = useState<{ r: Rect; free: boolean } | null>(null);
  const [brandId, setBrandId] = useState<number | "new">(brands[0]?.id ?? "new");
  const [draft, setDraft] = useState<BrandDraft>(emptyBrand());
  const [logo, setLogo] = useState<{ file: File | null; url: string | null }>({ file: null, url: null });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const cost = priceCents(size.w, size.h);
  const chosenExisting = typeof brandId === "number" ? brands.find((b) => b.id === brandId) : undefined;
  const previewLogo = chosenExisting ? chosenExisting.logo : logo.url;

  function choosePkg(id: string) {
    setPkg(id);
    const p = PACKAGES.find((x) => x.id === id);
    if (p) setSize({ w: p.w, h: p.h });
    setSel(null);
  }

  async function findSpot() {
    setError("");
    const res = await fetch(`/api/wall/suggest?w=${size.w}&h=${size.h}`);
    const json = await res.json();
    if (!res.ok) return setError(json.error);
    setSel({ r: json, free: true });
    wall.current?.flyTo(json);
  }

  function nextFromSpace() {
    setError("");
    if (!sel) return setError("Click the wall to choose where your logo goes, or let us find a spot.");
    if (!sel.free) return setError("That spot overlaps another brand. Pick a white area.");
    setStep(1);
    window.scrollTo({ top: 0 });
  }

  function nextFromBrand() {
    setError("");
    if (brandId === "new") {
      if (!logo.file) return setError("Please upload your logo.");
      if (draft.name.trim().length < 2) return setError("Please enter your business name.");
      if (!draft.category) return setError("Please choose a category.");
      if (!draft.rights_confirmed) return setError("Please confirm you have the right to use this logo and content.");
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
      }
      const res = await fetch("/api/orders", { method: "POST", body: JSON.stringify({ brandId: id, ...sel.r }) });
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
      <ol className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Steps">
        {STEPS.map((s, i) => (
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
              <h1 className="font-display text-[clamp(28px,3.4vw,40px)] font-extrabold leading-[1.05]">Choose your space</h1>
              <p className="mt-2 text-muted">Pick a size, then click a white area of the wall. Blue means free, red means taken.</p>
            </div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Package">
              {PACKAGES.map((p) => (
                <button key={p.id} role="radio" aria-checked={pkg === p.id} onClick={() => choosePkg(p.id)}
                  className={`rounded-xl border p-3 text-left ${pkg === p.id ? "border-brand-600 bg-brand-50 ring-2 ring-brand-600" : "border-line hover:border-brand-200"}`}>
                  <span className="block font-semibold">{p.name}</span>
                  <span className="block text-sm text-muted">{p.w} × {p.h} · {money(priceCents(p.w, p.h))}</span>
                </button>
              ))}
              <button role="radio" aria-checked={pkg === "free"} onClick={() => { setPkg("free"); setSel(null); }}
                className={`rounded-xl border p-3 text-left ${pkg === "free" ? "border-brand-600 bg-brand-50 ring-2 ring-brand-600" : "border-line hover:border-brand-200"}`}>
                <span className="block font-semibold">Custom</span><span className="block text-sm text-muted">Your own size</span>
              </button>
            </div>
            {pkg === "free" && (
              <div className="grid grid-cols-2 gap-3">
                {(["w", "h"] as const).map((k) => (
                  <div key={k}>
                    <label className="label" htmlFor={`size-${k}`}>{k === "w" ? "Width" : "Height"} (units)</label>
                    <input id={`size-${k}`} type="number" min={1} max={200} className="input" value={size[k]}
                      onChange={(e) => { setSize({ ...size, [k]: Math.max(1, Math.min(200, Math.round(Number(e.target.value) || 1))) }); setSel(null); }} />
                  </div>
                ))}
              </div>
            )}
            <div className="rounded-2xl bg-ink p-5 text-white">
              <div className="flex items-baseline justify-between">
                <span className="text-white/70">{units(size.w, size.h).toLocaleString()} units</span>
                <span className="font-display text-3xl font-extrabold">{money(cost)}</span>
              </div>
              <p className="mt-1 text-sm text-white/60">{size.w} × {size.h} units at $1 each. One-time payment.</p>
              {sel && (
                <p className={`mt-3 text-[15px] ${sel.free ? "text-sun" : "text-red-300"}`}>
                  {sel.free ? `Spot chosen at column ${sel.r.x}, row ${sel.r.y}.` : "That spot overlaps another brand."}
                </p>
              )}
            </div>
            <div className="grid gap-2">
              <button className="btn btn-ghost" onClick={findSpot}>Find a free spot for me</button>
              <button className="btn btn-primary" onClick={nextFromSpace}>Continue</button>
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
          <h1 className="font-display text-[clamp(28px,3.4vw,40px)] font-extrabold leading-[1.05]">Your brand</h1>
          <p className="mt-2 text-muted">This is what visitors see when they click your logo. You can edit it any time from your dashboard.</p>
          {brands.length > 0 && (
            <div className="mt-6">
              <label className="label" htmlFor="which-brand">Which brand is this for?</label>
              <select id="which-brand" className="input" value={String(brandId)} onChange={(e) => setBrandId(e.target.value === "new" ? "new" : Number(e.target.value))}>
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                <option value="new">A new brand</option>
              </select>
            </div>
          )}
          {brandId === "new" && (
            <div className="mt-6">
              <BrandForm value={draft} onChange={setDraft} logoPreview={logo.url} onLogo={(file, url) => setLogo({ file, url })} logoRequired />
            </div>
          )}
          {error && <p role="alert" className="mt-4 text-[15px] text-red-700">{error}</p>}
          <div className="mt-8 flex justify-between gap-3">
            <button className="btn btn-ghost" onClick={() => setStep(0)}>Back</button>
            <button className="btn btn-primary" onClick={nextFromBrand}>Preview</button>
          </div>
        </div>
      )}

      {step === 2 && sel && (
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">
            <h1 className="font-display text-[clamp(28px,3.4vw,40px)] font-extrabold leading-[1.05]">Preview and pay</h1>
            <p className="mt-2 text-muted">This is how your logo sits on the wall. Zoom out to see it among its neighbours.</p>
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
                  {!chosenExisting && <div className="text-sm text-muted">{categoryName(draft.category)}{draft.city ? ` · ${draft.city}` : ""}</div>}
                </div>
              </div>
              {!chosenExisting && draft.tagline && <p className="mt-3 text-[15px]">{draft.tagline}</p>}
            </div>
            <div className="card p-5">
              <dl className="space-y-2 text-[15px]">
                <div className="flex justify-between"><dt className="text-muted">Size</dt><dd>{sel.r.w} × {sel.r.h} units</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Position</dt><dd>column {sel.r.x}, row {sel.r.y}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Price per unit</dt><dd>$1</dd></div>
                <div className="flex justify-between border-t border-line pt-3 text-lg font-bold"><dt>Total</dt><dd>{money(cost)}</dd></div>
              </dl>
              <p className="mt-3 text-sm text-muted">We hold your spot for {RESERVATION_MINUTES} minutes while you pay. After payment our team reviews your logo and page, usually within one working day. If we can&apos;t approve it, you get a full refund.</p>
              {error && <p role="alert" className="mt-3 text-[15px] text-red-700">{error}</p>}
              <button disabled={busy} className="btn btn-primary mt-4 w-full text-lg" onClick={pay}>{busy ? "Holding your spot…" : `Hold spot and pay ${money(cost)}`}</button>
              <button className="btn mt-2 w-full text-muted" onClick={() => setStep(1)}>Back</button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
