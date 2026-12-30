"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatPrice } from "@/lib/price";
import type { Field, FoundItem, Reading } from "@/lib/importer";
import { cutAll, prepare, type Cut, type Shot } from "./importPictures";

type FieldRow = Reading["fields"][number] & { on: boolean };
type ItemRow = FoundItem & { on: boolean; cut: Cut | null; withPhoto: boolean };
type PhotoRow = { cut: Cut; caption: string; on: boolean };
type SectionRow = { title: string; body: string; on: boolean };
type Review = { fields: FieldRow[]; items: ItemRow[]; photos: PhotoRow[]; sections: SectionRow[]; left: Reading["left"] };
type Saved = { added: number; updated: number; photos: number; fields: number; sections: number; waiting: boolean };
type Props = {
  brandId: number; slug: string; currencies: readonly string[]; plan: "free" | "plus" | "pro"; helper: boolean; maxFiles: number; maxText: number;
  /** Files the owner sent with a request to set the page up, for our team. */
  sent: { url: string; name: string; type: string }[];
};

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,application/pdf";
const LONG: Field[] = ["description", "hours"];
const amount = (s: string) => { const n = Number(s.replace(/\s/g, "").replace(",", ".")); return s.trim() && Number.isFinite(n) ? n : null; };
const newPrice = (i: Pick<ItemRow, "existing" | "price" | "currency">) => !!i.existing && amount(i.price) !== null && (amount(i.price) !== i.existing.price || i.currency !== i.existing.currency);

/** Ticks what is safe to add: what fills an empty place. Nothing the owner already has is replaced unless they tick it. */
function toReview(r: Reading, itemCuts: (Cut | null)[], photoCuts: (Cut | null)[]): Review {
  let room = r.left.items;
  return {
    left: r.left,
    fields: r.fields.map((f) => ({ ...f, on: !f.now })),
    items: r.items.map((i, k) => ({ ...i, cut: itemCuts[k], withPhoto: !!itemCuts[k], on: i.existing ? newPrice(i) && !i.unsure : room-- > 0 })),
    photos: r.photos.flatMap((p, k) => (photoCuts[k] ? [{ cut: photoCuts[k]!, caption: p.caption }] : [])).map((p, k) => ({ ...p, on: k < r.left.photos })),
    sections: r.sections.map((s, k) => ({ ...s, on: k < r.left.sections })),
  };
}

/** Import: the owner adds screenshots or a price list, checks what was found, and adds what they tick. */
export function ImportPage(p: Props) {
  const { t, lang, href } = useI18n();
  const g = t.imports, c = t.catalog;
  const [shots, setShots] = useState<Shot[]>([]);
  const [text, setText] = useState("");
  const [stage, setStage] = useState<"pick" | "reading" | "review" | "done">("pick");
  const [opening, setOpening] = useState(false);
  const [found, setFound] = useState(0);
  const [err, setErr] = useState("");
  const [rv, setRv] = useState<Review | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const stop = useRef<AbortController | null>(null);
  const top = useRef<HTMLHeadingElement>(null);
  const base = `/dashboard/brand/${p.brandId}`;

  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (stage !== "review") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [stage]);
  // Each step replaces the one before, so start reading it from its heading.
  const go = (s: typeof stage) => { setStage(s); setErr(""); requestAnimationFrame(() => { top.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }); };

  async function add(files: File[]) {
    setErr(""); setOpening(true);
    const ready: Shot[] = [];
    let bad = "";
    for (const f of files) {
      if (f.size > 25 * 1024 * 1024 || (/\.pdf$/i.test(f.name) && f.size > 8 * 1024 * 1024)) { bad = fill(g.tooBig, { name: f.name }); continue; }
      try { ready.push(...(await prepare(f))); } catch { bad = fill(g.cantOpen, { name: f.name }); }
    }
    const all = [...shots, ...ready];
    if (all.length > p.maxFiles) bad = fill(g.tooMany, { max: p.maxFiles });
    setShots(all.slice(0, p.maxFiles));
    setErr(bad); setOpening(false);
  }

  async function addSent() {
    setOpening(true);
    const files = await Promise.all(p.sent.map(async (s) => {
      const r = await fetch(s.url).catch(() => null);
      return r?.ok ? new File([await r.blob()], s.type === "application/pdf" ? `${s.name.replace(/\.pdf$/i, "")}.pdf` : s.name, { type: s.type }) : null;
    }));
    await add(files.filter((f): f is File => !!f));
  }

  async function read() {
    const ctl = (stop.current = new AbortController());
    setFound(0); go("reading");
    const fd = new FormData();
    shots.forEach((s, i) => fd.append("files", s.send, s.pdf ? `${i}.pdf` : `${i}.jpg`));
    fd.set("text", text);
    try {
      const res = await fetch(`/api/brands/${p.brandId}/import`, { method: "POST", body: fd, signal: ctl.signal });
      if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? g.failed);
      const lines = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = "", done: Reading | null = null;
      for (;;) {
        const { value, done: end } = await lines.read();
        rest += value ?? "";
        const parts = rest.split("\n");
        rest = parts.pop()!;
        for (const l of parts) {
          const j = JSON.parse(l) as { n?: number; done?: Reading; error?: string };
          if (j.error) throw new Error(j.error);
          if (j.done) done = j.done; else setFound(j.n ?? 0);
        }
        if (end) break;
      }
      if (!done) throw new Error(g.failed);
      const cuts = await cutAll(shots, [...done.items.map((i) => ({ crop: i.crop, as: "item" as const })), ...done.photos.map((x) => ({ crop: x.crop, as: "photo" as const }))]).catch(() => []);
      if (ctl.signal.aborted) return;
      const next = toReview(done, done.items.map((_, i) => cuts[i] ?? null), done.photos.map((_, i) => cuts[done!.items.length + i] ?? null));
      if (!next.fields.length && !next.items.length && !next.photos.length && !next.sections.length) { go("pick"); setErr(g.nothing); return; }
      setRv(next); go("review");
    } catch (e) {
      if (ctl.signal.aborted) return;
      go("pick");
      setErr(e instanceof TypeError || e instanceof SyntaxError || !(e as Error).message ? g.failed : (e as Error).message);
    }
  }

  async function save() {
    if (!rv) return;
    setSaving(true); setErr("");
    const fd = new FormData();
    const items = rv.items.filter((i) => i.on).map((i, k) => {
      const photo = i.cut && i.withPhoto ? `i${k}` : undefined;
      if (photo) fd.set(photo, i.cut!.blob, `${photo}.jpg`);
      return { id: i.existing?.id, kind: i.kind, name: i.name, description: i.description, price: i.price, currency: i.currency, price_text: i.price_text, grp: i.grp, photo };
    });
    const photos = rv.photos.filter((x) => x.on).map((x, k) => { fd.set(`p${k}`, x.cut.blob, `p${k}.jpg`); return { photo: `p${k}`, caption: x.caption }; });
    fd.set("data", JSON.stringify({
      fields: Object.fromEntries(rv.fields.filter((f) => f.on).map((f) => [f.key, f.found])), items, photos,
      sections: rv.sections.filter((s) => s.on).map(({ title, body }) => ({ title, body })),
    }));
    const res = await fetch(`/api/brands/${p.brandId}/import`, { method: "PUT", body: fd }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setSaving(false);
    if (!res?.ok) { setErr(j.error ?? g.failed); return; }
    setSaved(j); go("done");
  }

  const change = <K extends "fields" | "items" | "photos" | "sections">(k: K, i: number, v: Partial<Review[K][number]>) =>
    setRv((r) => r && { ...r, [k]: r[k].map((x, n) => (n === i ? { ...x, ...v } : x)) });
  const restart = () => { setShots([]); setText(""); setRv(null); setSaved(null); go("pick"); };
  const heading = "font-display text-4xl font-extrabold leading-[1.05] outline-none";
  const tick = "mt-1 h-5 w-5 shrink-0 accent-brand-600";

  if (stage === "reading") return (
    <div className="mx-auto max-w-3xl px-4 py-10" data-testid="import-reading">
      <h1 ref={top} tabIndex={-1} className={heading}>{g.reading}</h1>
      <p className="mt-3 text-lg text-muted">{g.readingHint}</p>
      <p role="status" className="mt-8 flex items-center gap-3 text-[17px] font-semibold">
        <span aria-hidden="true" className="h-5 w-5 shrink-0 animate-spin rounded-full border-3 border-brand-200 border-t-brand-600" />
        {found ? fill(g.foundSoFar, { n: found }) : g.looking}
      </p>
      <button type="button" className="btn btn-ghost mt-8" onClick={() => { stop.current?.abort(); go("pick"); }}>{g.stop}</button>
    </div>
  );

  if (stage === "done" && saved) return (
    <div className="mx-auto max-w-3xl px-4 py-10" data-testid="import-done">
      <h1 ref={top} tabIndex={-1} className={heading}>{g.doneTitle}</h1>
      <ul className="mt-5 space-y-1.5 text-[17px]">
        {([["fields", g.doneFields], ["added", g.doneAdded], ["updated", g.doneUpdated], ["photos", g.donePhotos], ["sections", g.doneSections]] as const)
          .filter(([k]) => saved[k] > 0).map(([k, label]) => <li key={k} className="flex gap-3"><span aria-hidden="true" className="text-brand-600">✓</span>{fill(label, { n: saved[k] })}</li>)}
      </ul>
      {saved.waiting && <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-[15px] text-amber-950">{t.safety.savedWaiting}</p>}
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href={href(`/b/${p.slug}`)} className="btn btn-primary">{t.page.view}</Link>
        <Link href={href(`${base}/catalog`)} className="btn btn-ghost">{c.tab}</Link>
        <button type="button" className="btn btn-ghost" onClick={restart}>{g.more}</button>
      </div>
    </div>
  );

  if (stage === "review" && rv) {
    const fresh = rv.items.filter((i) => i.on && !i.existing).length, pics = rv.photos.filter((x) => x.on).length, secs = rv.sections.filter((s) => s.on).length;
    const over = fresh > rv.left.items || pics > rv.left.photos || secs > rv.left.sections;
    const total = rv.items.filter((i) => i.on).length + pics + secs + rv.fields.filter((f) => f.on).length;
    const badName = rv.items.some((i) => i.on && !i.existing && i.name.trim().length < 2), badPrice = rv.items.some((i) => i.on && i.price.trim() !== "" && !((amount(i.price) ?? -1) >= 0));
    const count = (n: number, max: number) => <span className={`text-sm font-semibold ${n > max ? "text-red-700" : "text-muted"}`} data-testid="room">{fill(g.room, { n, max })}</span>;
    return (
      <div className="mx-auto max-w-4xl px-4 py-10" data-testid="import-review">
        <h1 ref={top} tabIndex={-1} className={heading}>{g.checkTitle}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted">{g.checkLead}</p>

        {rv.fields.length > 0 && (
          <section className="mt-10" aria-labelledby="im-fields">
            <h2 id="im-fields" className="font-display text-2xl font-bold">{g.about}</h2>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {rv.fields.map((f, i) => (
                <li key={f.key} className="flex gap-3 py-4" data-testid={`field-${f.key}`}>
                  <input type="checkbox" className={tick} checked={f.on} onChange={(e) => change("fields", i, { on: e.target.checked })} aria-label={fill(g.use, { what: g.fields[f.key] })} />
                  <div className={`min-w-0 flex-1 ${f.on ? "" : "opacity-60"}`}>
                    <label className="label" htmlFor={`im-${f.key}`}>{g.fields[f.key]}</label>
                    {LONG.includes(f.key)
                      ? <textarea id={`im-${f.key}`} className="input" rows={f.key === "hours" ? 3 : 6} maxLength={f.key === "hours" ? 400 : 3000} value={f.found} onChange={(e) => change("fields", i, { found: e.target.value })} />
                      : <input id={`im-${f.key}`} className="input" maxLength={f.key === "tagline" ? 120 : 200} value={f.found} onChange={(e) => change("fields", i, { found: e.target.value })} />}
                    {f.now && <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-sm text-muted">{fill(g.now, { text: f.now })}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {rv.items.length > 0 && (
          <section className="mt-12" aria-labelledby="im-items">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 id="im-items" className="font-display text-2xl font-bold">{c.title}</h2>
              {count(fresh, rv.left.items)}
              <span className="flex gap-4 sm:ml-auto">
                <button type="button" className="min-h-9 text-sm font-semibold text-brand-600 hover:underline" onClick={() => setRv({ ...rv, items: rv.items.map((x) => ({ ...x, on: true })) })}>{g.all}</button>
                <button type="button" className="min-h-9 text-sm font-semibold text-brand-600 hover:underline" onClick={() => setRv({ ...rv, items: rv.items.map((x) => ({ ...x, on: false })) })}>{g.none}</button>
              </span>
            </div>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {rv.items.map((it, i) => {
                const now = it.existing && (it.existing.price == null ? c.ask : formatPrice(it.existing.price, it.existing.currency, lang));
                return (
                  <li key={i} className="flex gap-3 py-4" data-testid="found-item">
                    <input type="checkbox" className={tick} checked={it.on} onChange={(e) => change("items", i, { on: e.target.checked })} aria-label={fill(g.use, { what: it.existing?.name ?? it.name })} />
                    <div className={`min-w-0 flex-1 ${it.on ? "" : "opacity-60"}`}>
                      <div className="flex gap-3">
                        {it.cut && (
                          <button type="button" className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-paper" aria-pressed={it.withPhoto} onClick={() => change("items", i, { withPhoto: !it.withPhoto })} title={it.withPhoto ? c.removePhoto : c.addPhoto} aria-label={`${it.withPhoto ? c.removePhoto : c.addPhoto}: ${it.name}`} data-testid="item-cut">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={it.cut.url} alt="" className={`h-full w-full object-cover ${it.withPhoto ? "" : "opacity-25"}`} />
                            <span aria-hidden="true" className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-white/90 text-sm font-bold">{it.withPhoto ? "×" : "+"}</span>
                          </button>
                        )}
                        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_88px] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_130px_92px]">
                          {it.existing ? <p className="col-span-2 font-semibold sm:col-span-1">{it.existing.name}</p>
                            : <input className="input col-span-2 sm:col-span-1" aria-label={c.name} maxLength={80} value={it.name} onChange={(e) => change("items", i, { name: e.target.value })} />}
                          <input className="input" aria-label={`${c.price}: ${it.name}`} inputMode="decimal" placeholder={c.ask} value={it.price} onChange={(e) => change("items", i, { price: e.target.value })} />
                          <select className="input !px-2" aria-label={`${c.currency}: ${it.name}`} value={it.currency} onChange={(e) => change("items", i, { currency: e.target.value })}>
                            {p.currencies.map((x) => <option key={x} value={x}>{x}</option>)}
                          </select>
                        </div>
                      </div>
                      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                        {it.existing && <span className={`rounded-full px-2 py-0.5 font-semibold ${newPrice(it) ? "bg-brand-100 text-brand-700" : "bg-paper"}`} data-testid="item-known">{newPrice(it) ? fill(g.priceChange, { old: now! }) : g.known}</span>}
                        {it.unsure && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-950">{g.unsure}</span>}
                        {[it.grp, it.price_text, it.description].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-sm text-muted">{g.itemsHint}</p>
          </section>
        )}

        {rv.photos.length > 0 && (
          <section className="mt-12" aria-labelledby="im-photos">
            <div className="flex flex-wrap items-baseline gap-x-4"><h2 id="im-photos" className="font-display text-2xl font-bold">{g.photos}</h2>{count(pics, rv.left.photos)}</div>
            <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {rv.photos.map((x, i) => (
                <li key={i} data-testid="found-photo">
                  <label className="block cursor-pointer">
                    <span className="relative block overflow-hidden rounded-xl border border-line bg-paper">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={x.cut.url} alt="" className={`aspect-[4/3] w-full object-cover ${x.on ? "" : "opacity-40"}`} />
                      <input type="checkbox" className="absolute left-2.5 top-2.5 h-6 w-6 accent-brand-600" checked={x.on} onChange={(e) => change("photos", i, { on: e.target.checked })} aria-label={fill(g.use, { what: x.caption || g.photo })} />
                    </span>
                    {x.caption && <span className="mt-1.5 block text-sm text-muted">{x.caption}</span>}
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}

        {rv.sections.length > 0 && (
          <section className="mt-12" aria-labelledby="im-texts">
            <div className="flex flex-wrap items-baseline gap-x-4"><h2 id="im-texts" className="font-display text-2xl font-bold">{g.texts}</h2>{count(secs, rv.left.sections)}</div>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {rv.sections.map((s, i) => (
                <li key={i} className="flex gap-3 py-4" data-testid="found-section">
                  <input type="checkbox" className={tick} checked={s.on} onChange={(e) => change("sections", i, { on: e.target.checked })} aria-label={fill(g.use, { what: s.title })} />
                  <div className={`grid min-w-0 flex-1 gap-2 ${s.on ? "" : "opacity-60"}`}>
                    <input className="input font-semibold" aria-label={g.textTitle} maxLength={80} value={s.title} onChange={(e) => change("sections", i, { title: e.target.value })} />
                    <textarea className="input" aria-label={s.title} rows={3} maxLength={3000} value={s.body} onChange={(e) => change("sections", i, { body: e.target.value })} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="sticky bottom-0 z-20 -mx-4 mt-10 border-t border-line bg-white px-4 py-4">
          {over && (
            <p role="alert" className="mb-3 text-[15px] text-red-700" data-testid="no-room">
              {g.noRoom} {p.plan !== "pro" && !p.helper && <Link href={href(`${base}/site?tab=plan`)} target="_blank" className="font-semibold underline">{g.seePlans}</Link>}
            </p>
          )}
          {(badName || badPrice) && <p role="alert" className="mb-3 text-[15px] text-red-700">{badName ? g.needName : g.needPrice}</p>}
          {err && <p role="alert" className="mb-3 text-[15px] text-red-700">{err}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary" disabled={saving || !total || over || badName || badPrice} onClick={save} data-testid="import-save">{saving ? g.saving : g.save}</button>
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => go("pick")}>{g.back}</button>
            <span className="text-sm text-muted">{fill(g.ticked, { n: total })}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10" data-testid="import-pick">
      <h1 ref={top} tabIndex={-1} className={heading}>{g.title}</h1>
      <p className="mt-3 text-lg text-muted">{g.lead}</p>
      <form className="mt-8 space-y-6" onSubmit={(e) => { e.preventDefault(); void read(); }}>
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!opening) void add([...e.dataTransfer.files]); }} className="rounded-2xl border-2 border-dashed border-line bg-paper p-5 sm:p-6">
          <div className="flex flex-wrap gap-3">
            <label className={`btn btn-primary cursor-pointer focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-brand-500 ${opening ? "opacity-50" : ""}`}>
              {opening ? g.opening : g.choose}
              <input type="file" multiple accept={ACCEPT} disabled={opening} className="sr-only" data-testid="import-files" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void add(f); }} />
            </label>
            {p.sent.length > 0 && <button type="button" className="btn btn-ghost" disabled={opening} onClick={addSent} data-testid="import-sent">{fill(g.useSent, { n: p.sent.length })}</button>}
          </div>
          <p className="mt-3 text-[15px] text-muted">{fill(g.chooseHint, { max: p.maxFiles })}</p>
          {shots.length > 0 && (
            <ul className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-5" aria-label={g.chosen} data-testid="import-shots">
              {shots.map((s, i) => (
                <li key={s.id} className="relative overflow-hidden rounded-xl border border-line bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {s.pdf ? <span className="grid aspect-[3/4] place-items-center p-2 text-center text-sm font-semibold text-muted"><span className="w-full"><span className="block text-lg">PDF</span><span className="block truncate">{s.name}</span></span></span> : <img src={s.url} alt={s.name} className="aspect-[3/4] w-full object-cover object-top" />}
                  <button type="button" className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full bg-white/95 text-lg font-bold shadow" aria-label={fill(g.drop, { n: i + 1 })} onClick={() => setShots(shots.filter((x) => x.id !== s.id))}>×</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <label className="label" htmlFor="im-text">{g.text}</label>
          <textarea id="im-text" className="input" rows={4} maxLength={p.maxText} value={text} placeholder={g.textPh} onChange={(e) => setText(e.target.value)} />
        </div>
        {err && <p role="alert" className="text-red-700">{err}</p>}
        <div>
          <button className="btn btn-primary" disabled={opening || (!shots.length && text.trim().length < 10)} data-testid="import-read">{g.read}</button>
          <p className="mt-3 text-sm text-muted">{g.safe}</p>
        </div>
      </form>
      <section className="mt-10 border-t border-line pt-6">
        <h2 className="font-semibold">{g.tipsTitle}</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] text-muted">{g.tips.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
    </div>
  );
}
