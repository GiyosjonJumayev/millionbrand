"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

export type EditorPhoto = { id: number; url: string; caption: string };

/** Cover and photo gallery. Photos are saved as soon as they are uploaded, moved or deleted. */
export function PhotosTab({ brandId, cover, photos: given, limit, max, onPlan }: { brandId: number; cover: string | null; photos: EditorPhoto[]; limit: number; max: number; onPlan: () => void }) {
  const { t } = useI18n();
  const g = t.page;
  const router = useRouter();
  const [photos, setPhotos] = useState(given);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [confirm, setConfirm] = useState<number | null>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  useEffect(() => setPhotos(given), [given]);
  const api = `/api/brands/${brandId}/photos`;
  const call = async (url: string, init: RequestInit) => {
    const res = await fetch(url, init).catch(() => null);
    if (!res?.ok) setErr(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? g.failed);
    return !!res?.ok;
  };

  async function upload(files: FileList | null, field: "photo" | "cover") {
    if (!files?.length) return;
    setErr("");
    const list = [...files].slice(0, field === "cover" ? 1 : limit - photos.length);
    for (const [i, f] of list.entries()) {
      setBusy(field === "cover" ? g.uploadingCover : fill(g.uploading, { i: i + 1, n: list.length }));
      const fd = new FormData();
      fd.set(field, f);
      if (!(await call(api, { method: "POST", body: fd }))) break;
    }
    setBusy("");
    if (coverInput.current) coverInput.current.value = "";
    if (photoInput.current) photoInput.current.value = "";
    router.refresh();
  }
  async function move(i: number, d: -1 | 1) {
    const next = [...photos];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setPhotos(next);
    await call(api, { method: "PATCH", body: JSON.stringify({ order: next.map((x) => x.id) }) });
    router.refresh();
  }
  async function remove(id: number) {
    setConfirm(null);
    setPhotos((ps) => ps.filter((x) => x.id !== id));
    await call(`${api}?id=${id}`, { method: "DELETE" });
    router.refresh();
  }
  const full = photos.length >= limit;

  return (
    <div>
      <section aria-labelledby="pg-cover">
        <h2 id="pg-cover" className="font-display text-xl font-bold">{g.cover}</h2>
        <p className="text-sm text-muted">{g.coverHint}</p>
        <div className="mt-3 aspect-[3/1] overflow-hidden rounded-xl bg-paper">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center p-4 text-center text-sm text-muted">{g.noCover}</div>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <label className="btn btn-primary cursor-pointer">{cover ? g.changeCover : g.addCover}
            <input ref={coverInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" data-testid="cover-input" onChange={(e) => upload(e.target.files, "cover")} disabled={!!busy} /></label>
          {cover && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={async () => { await call(`${api}?cover=1`, { method: "DELETE" }); router.refresh(); }}>{g.removeCover}</button>}
        </div>
      </section>
      <section className="mt-8" aria-labelledby="pg-photos">
        <h2 id="pg-photos" className="font-display text-xl font-bold">{g.photos} <span className="text-base font-medium text-muted">{fill(g.photosCount, { n: photos.length, max: limit })}</span></h2>
        <p className="text-sm text-muted">{g.photosHint}</p>
        <label className={`btn btn-primary mt-3 ${full || busy ? "pointer-events-none opacity-50" : "cursor-pointer"}`}>{g.addPhotos}
          <input ref={photoInput} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" data-testid="photo-input" onChange={(e) => upload(e.target.files, "photo")} disabled={full || !!busy} /></label>
        {busy && <p role="status" className="mt-3 text-sm text-muted">{busy}</p>}
        {err && <p role="alert" className="mt-3 text-sm text-red-700">{err}</p>}
        {photos.length > limit && <p className="mt-3 text-sm text-amber-900">{fill(g.hidden, { n: limit })}</p>}
        {full && limit < max && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{fill(t.builder.photosLimit, { n: limit })} <button type="button" className="font-semibold underline" onClick={onPlan}>{t.builder.seePlans}</button></p>
        )}
        {photos.length === 0 && <p className="mt-4 rounded-xl border-2 border-dashed border-line p-6 text-center text-muted">{g.noPhotos}</p>}
        <ul className="mt-4 grid grid-cols-2 gap-3">
          {photos.map((ph, i) => (
            <li key={ph.id} className="overflow-hidden rounded-xl border border-line" data-testid="photo-item">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ph.url} alt={ph.caption} className="aspect-[4/3] w-full bg-paper object-cover" />
              <div className="space-y-2 p-2">
                <label className="sr-only" htmlFor={`cap-${ph.id}`}>{g.caption}</label>
                <input id={`cap-${ph.id}`} defaultValue={ph.caption} maxLength={140} placeholder={g.captionPh} className="input !min-h-10"
                  onBlur={async (e) => { if (e.target.value !== ph.caption) { await call(api, { method: "PATCH", body: JSON.stringify({ id: ph.id, caption: e.target.value }) }); router.refresh(); } }} />
                <div className="flex flex-wrap items-center gap-1">
                  <button type="button" className="btn btn-ghost !min-h-10 !px-3" aria-label={g.moveLeft} disabled={i === 0} onClick={() => move(i, -1)}>←</button>
                  <button type="button" className="btn btn-ghost !min-h-10 !px-3" aria-label={g.moveRight} disabled={i === photos.length - 1} onClick={() => move(i, 1)}>→</button>
                  {confirm === ph.id
                    ? <><button type="button" className="btn !min-h-10 bg-red-600 !px-3 text-white" onClick={() => remove(ph.id)}>{g.confirmDelete}</button><button type="button" className="btn btn-ghost !min-h-10 !px-3" onClick={() => setConfirm(null)}>{g.cancel}</button></>
                    : <button type="button" className="btn btn-ghost !min-h-10 ml-auto !px-3 text-red-700" aria-label={g.delete} onClick={() => setConfirm(ph.id)}>✕</button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
