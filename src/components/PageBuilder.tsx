"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

type Photo = { id: number; url: string; caption: string };
type Section = { title: string; body: string };
type Props = {
  brandId: number; slug: string; live: boolean; plusUntil: string | null; price: string;
  limits: { photos: number; sections: number }; plusLimits: { photos: number; sections: number };
  cover: string | null; photos: Photo[]; sections: Section[]; hours: string; whatsapp: string;
  steps: Record<"cover" | "photos" | "about" | "sections" | "contact" | "hours", boolean>;
};

/** The owner's page builder: cover, photo gallery, their own sections, hours and WhatsApp, and Page Plus. */
export function PageBuilder(p: Props) {
  const { t, lang, href } = useI18n();
  const g = t.page;
  const router = useRouter();
  const [photos, setPhotos] = useState(p.photos);
  const [sections, setSections] = useState<Section[]>(p.sections);
  const [hours, setHours] = useState(p.hours);
  const [whatsapp, setWhatsapp] = useState(p.whatsapp);
  const [busy, setBusy] = useState<string>("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string; where: string } | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  useEffect(() => setPhotos(p.photos), [p.photos]);

  const say = (where: string, ok: boolean, text: string) => setMsg({ where, ok, text });
  const errorOf = async (res: Response) => ((await res.json().catch(() => ({}))) as { error?: string }).error ?? g.failed;
  const api = `/api/brands/${p.brandId}`;

  async function upload(files: FileList | null, field: "photo" | "cover") {
    if (!files?.length) return;
    const list = [...files].slice(0, field === "cover" ? 1 : p.limits.photos - photos.length);
    if (!list.length) { say("photos", false, g.full); return; }
    for (const [i, f] of list.entries()) {
      setBusy(field === "cover" ? g.uploadingCover : fill(g.uploading, { i: i + 1, n: list.length }));
      const fd = new FormData();
      fd.set(field, f);
      const res = await fetch(`${api}/photos`, { method: "POST", body: fd });
      if (!res.ok) { say(field === "cover" ? "cover" : "photos", false, await errorOf(res)); break; }
    }
    setBusy("");
    if (coverInput.current) coverInput.current.value = "";
    if (photoInput.current) photoInput.current.value = "";
    router.refresh();
  }

  async function removeCover() {
    const res = await fetch(`${api}/photos?cover=1`, { method: "DELETE" });
    if (!res.ok) say("cover", false, await errorOf(res));
    router.refresh();
  }

  async function caption(id: number, text: string) {
    const res = await fetch(`${api}/photos`, { method: "PATCH", body: JSON.stringify({ id, caption: text }) });
    if (!res.ok) say("photos", false, await errorOf(res));
  }

  async function move(i: number, d: -1 | 1) {
    const next = [...photos];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setPhotos(next);
    const res = await fetch(`${api}/photos`, { method: "PATCH", body: JSON.stringify({ order: next.map((x) => x.id) }) });
    if (!res.ok) say("photos", false, await errorOf(res));
  }

  async function remove(id: number) {
    setConfirm(null);
    setPhotos((ps) => ps.filter((x) => x.id !== id));
    const res = await fetch(`${api}/photos?id=${id}`, { method: "DELETE" });
    if (!res.ok) say("photos", false, await errorOf(res));
    router.refresh();
  }

  async function saveText(e: React.FormEvent) {
    e.preventDefault();
    setBusy(g.saving);
    const res = await fetch(`${api}/page`, { method: "PUT", body: JSON.stringify({ hours, whatsapp, sections }) });
    setBusy("");
    if (res.ok) { say("text", true, g.saved); router.refresh(); }
    else say("text", false, await errorOf(res));
  }

  async function buyPlus() {
    setBusy(g.opening);
    const res = await fetch(`${api}/upgrades`, { method: "POST", body: JSON.stringify({ kind: "plus", lang }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = j.checkoutUrl;
    else { setBusy(""); say("plus", false, j.error ?? g.failed); }
  }

  const setSection = (i: number, v: Partial<Section>) => setSections((s) => s.map((x, k) => (k === i ? { ...x, ...v } : x)));
  const moveSection = (i: number, d: -1 | 1) => setSections((s) => {
    const n = [...s], j = i + d;
    if (j < 0 || j >= n.length) return s;
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });
  const note = (where: string) => msg?.where === where && (
    <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-sm ${where === "plus" ? (msg.ok ? "text-emerald-300" : "text-red-200") : msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>
  );

  const stepNames = Object.entries(p.steps) as [keyof Props["steps"], boolean][];
  const done = stepNames.filter(([, v]) => v).length;
  const pct = Math.round((done / stepNames.length) * 100);
  const plus = !!p.plusUntil;
  const atPhotoLimit = photos.length >= p.limits.photos;
  const atSectionLimit = sections.length >= p.limits.sections;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{g.title}</h1>
          <p className="mt-2 max-w-2xl text-muted">{g.lead}</p>
        </div>
        <Link href={href(`/b/${p.slug}`)} className="btn btn-ghost" target="_blank">{g.view} ↗</Link>
      </div>

      {/* How complete the page is */}
      <section className="card mt-6 p-5" aria-labelledby="pg-progress">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="pg-progress" className="font-display text-xl font-bold">{fill(g.progress, { pct })}</h2>
          {plus ? <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">★ {fill(g.plusUntil, { date: p.plusUntil!.slice(0, 10) })}</span> : null}
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-labelledby="pg-progress">
          <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <ul className="mt-4 grid gap-2 text-[15px] sm:grid-cols-3">
          {stepNames.map(([k, v]) => (
            <li key={k} className={`flex items-center gap-2 ${v ? "text-ink" : "text-muted"}`}>
              <span aria-hidden="true" className={`grid h-5 w-5 place-items-center rounded-full text-xs ${v ? "bg-emerald-600 text-white" : "border border-line"}`}>{v ? "✓" : ""}</span>
              {(g.steps as Record<string, string>)[k]}
              <span className="sr-only">{v ? g.stepDone : g.stepTodo}</span>
            </li>
          ))}
        </ul>
        {!p.steps.about && <p className="mt-3 text-sm text-muted">{g.aboutHint} <Link className="font-semibold text-brand-600 hover:underline" href={href(`/dashboard/brand/${p.brandId}`)}>{g.aboutLink}</Link></p>}
      </section>

      {/* Cover */}
      <section className="card mt-6 overflow-hidden" aria-labelledby="pg-cover">
        <div className="relative aspect-[3/1] bg-paper">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.cover ? <img src={p.cover} alt="" className="h-full w-full object-cover" /> : (
            <div className="grid h-full place-items-center p-4 text-center text-muted">{g.noCover}</div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 p-5">
          <div className="mr-auto">
            <h2 id="pg-cover" className="font-display text-xl font-bold">{g.cover}</h2>
            <p className="text-sm text-muted">{g.coverHint}</p>
          </div>
          <label className="btn btn-primary cursor-pointer">
            {p.cover ? g.changeCover : g.addCover}
            <input ref={coverInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" data-testid="cover-input"
              onChange={(e) => upload(e.target.files, "cover")} disabled={!!busy} />
          </label>
          {p.cover && <button className="btn btn-ghost" onClick={removeCover} disabled={!!busy}>{g.removeCover}</button>}
        </div>
        <div className="px-5 pb-4">{note("cover")}</div>
      </section>

      {/* Photos */}
      <section className="card mt-6 p-5" aria-labelledby="pg-photos">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h2 id="pg-photos" className="font-display text-xl font-bold">{g.photos}</h2>
            <p className="text-sm text-muted">{fill(g.photosCount, { n: photos.length, max: p.limits.photos })} · {g.photosHint}</p>
          </div>
          <label className={`btn btn-primary ${atPhotoLimit || busy ? "pointer-events-none opacity-50" : "cursor-pointer"}`}>
            {g.addPhotos}
            <input ref={photoInput} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" data-testid="photo-input"
              onChange={(e) => upload(e.target.files, "photo")} disabled={atPhotoLimit || !!busy} />
          </label>
        </div>
        {photos.length === 0 ? (
          <p className="mt-4 rounded-xl border-2 border-dashed border-line p-8 text-center text-muted">{g.noPhotos}</p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((ph, i) => (
              <li key={ph.id} className="overflow-hidden rounded-xl border border-line" data-testid="photo-item">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ph.url} alt={ph.caption} className="aspect-[4/3] w-full bg-paper object-cover" />
                <div className="space-y-2 p-3">
                  <label className="sr-only" htmlFor={`cap-${ph.id}`}>{g.caption}</label>
                  <input id={`cap-${ph.id}`} defaultValue={ph.caption} maxLength={140} placeholder={g.captionPh} className="input !min-h-10 text-sm"
                    onBlur={(e) => { if (e.target.value !== ph.caption) caption(ph.id, e.target.value); }} />
                  <div className="flex items-center gap-1">
                    <button className="btn btn-ghost !min-h-9 !px-3" aria-label={g.moveLeft} disabled={i === 0} onClick={() => move(i, -1)}>←</button>
                    <button className="btn btn-ghost !min-h-9 !px-3" aria-label={g.moveRight} disabled={i === photos.length - 1} onClick={() => move(i, 1)}>→</button>
                    {confirm === ph.id ? (
                      <span className="ml-auto flex items-center gap-1">
                        <button className="btn !min-h-9 bg-red-600 !px-3 text-white" onClick={() => remove(ph.id)}>{g.confirmDelete}</button>
                        <button className="btn btn-ghost !min-h-9 !px-3" onClick={() => setConfirm(null)}>{g.cancel}</button>
                      </span>
                    ) : (
                      <button className="btn btn-ghost !min-h-9 ml-auto !px-3 text-red-700" onClick={() => setConfirm(ph.id)}>{g.delete}</button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {busy && <p role="status" className="mt-3 text-sm text-muted">{busy}</p>}
        {note("photos")}
        {photos.length > p.limits.photos && <p className="mt-3 text-sm text-amber-900">{fill(g.hidden, { n: p.limits.photos })}</p>}
        {atPhotoLimit && !plus && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{fill(g.limitPhotos, { n: p.plusLimits.photos })}</p>}
      </section>

      {/* Text: sections, hours, WhatsApp */}
      <form onSubmit={saveText} className="card mt-6 p-5" aria-labelledby="pg-text">
        <h2 id="pg-text" className="font-display text-xl font-bold">{g.sections}</h2>
        <p className="text-sm text-muted">{fill(g.sectionsHint, { n: sections.length, max: p.limits.sections })}</p>
        <div className="mt-4 space-y-4">
          {sections.map((s, i) => (
            <fieldset key={i} className="rounded-xl border border-line p-4" data-testid="section-item">
              <legend className="sr-only">{fill(g.sectionN, { n: i + 1 })}</legend>
              <label className="label" htmlFor={`st-${i}`}>{g.sectionTitle}</label>
              <input id={`st-${i}`} className="input" maxLength={80} value={s.title} placeholder={g.sectionTitlePh} onChange={(e) => setSection(i, { title: e.target.value })} />
              <label className="label mt-3" htmlFor={`sb-${i}`}>{g.sectionBody}</label>
              <textarea id={`sb-${i}`} className="input min-h-28" maxLength={3000} value={s.body} placeholder={g.sectionBodyPh} onChange={(e) => setSection(i, { body: e.target.value })} />
              <div className="mt-2 flex items-center gap-1">
                <button type="button" className="btn btn-ghost !min-h-9 !px-3" aria-label={g.moveUp} disabled={i === 0} onClick={() => moveSection(i, -1)}>↑</button>
                <button type="button" className="btn btn-ghost !min-h-9 !px-3" aria-label={g.moveDown} disabled={i === sections.length - 1} onClick={() => moveSection(i, 1)}>↓</button>
                <button type="button" className="btn btn-ghost !min-h-9 ml-auto !px-3 text-red-700" onClick={() => setSections((x) => x.filter((_, k) => k !== i))}>{g.removeSection}</button>
              </div>
            </fieldset>
          ))}
        </div>
        {atSectionLimit ? (
          !plus && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{fill(g.limitSections, { n: p.plusLimits.sections })}</p>
        ) : (
          <button type="button" className="btn btn-ghost mt-3" onClick={() => setSections((s) => [...s, { title: "", body: "" }])}>+ {g.addSection}</button>
        )}

        <div className="mt-6 grid gap-4 border-t border-line pt-5 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="pg-hours">{g.hours}</label>
            <textarea id="pg-hours" className="input min-h-24" maxLength={400} value={hours} placeholder={g.hoursPh} onChange={(e) => setHours(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="pg-wa">{g.whatsapp}</label>
            <input id="pg-wa" className="input" inputMode="tel" value={whatsapp} placeholder="+998 90 123 45 67" onChange={(e) => setWhatsapp(e.target.value)} />
            <p className="mt-1 text-sm text-muted">{g.whatsappHint}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button className="btn btn-primary" disabled={!!busy}>{g.save}</button>
          {note("text")}
        </div>
      </form>

      {/* Page Plus */}
      <section className="mt-6 rounded-2xl bg-ink p-6 text-white" aria-labelledby="pg-plus">
        <div className="flex flex-wrap items-start gap-6">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold uppercase tracking-wide text-sun">★ Page Plus</p>
            <h2 id="pg-plus" className="mt-1 font-display text-2xl font-bold">{g.plusTitle}</h2>
            <ul className="mt-3 space-y-1.5 text-white/85">
              {fill(g.plusPoints, { photos: p.plusLimits.photos, sections: p.plusLimits.sections }).split("|").map((x) => <li key={x}>✓ {x}</li>)}
            </ul>
          </div>
          <div className="w-full sm:w-auto">
            <p className="font-display text-3xl font-extrabold">{p.price}<span className="text-base font-medium text-white/70"> / {g.year}</span></p>
            {p.live ? (
              <button className="btn btn-sun mt-3 w-full" onClick={buyPlus} disabled={!!busy} data-testid="buy-plus">{plus ? g.plusExtend : g.plusBuy}</button>
            ) : (
              <p className="mt-3 max-w-60 text-sm text-white/70">{g.plusAfterLive}</p>
            )}
          </div>
        </div>
        {note("plus")}
      </section>
    </div>
  );
}
