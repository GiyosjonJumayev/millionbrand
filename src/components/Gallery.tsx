"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

type Photo = { url: string; caption: string; w: number; h: number };

/** A brand's photo grid. A photo opens full size in a dialog with arrows, swipe and Escape. */
export function Gallery({ photos, name, view = "grid" }: { photos: Photo[]; name: string; view?: "grid" | "large" }) {
  const { t } = useI18n();
  const g = t.page;
  const [open, setOpen] = useState<number | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const touch = useRef<number | null>(null);

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open !== null && !d.open) d.showModal();
    if (open === null && d.open) d.close();
  }, [open]);

  const step = (n: number) => setOpen((i) => (i === null ? i : (i + n + photos.length) % photos.length));
  const cur = open !== null ? photos[open] : null;

  return (
    <>
      <ul className={view === "large" ? "mt-5 gap-4 @2xl:columns-2" : "mt-4 grid grid-cols-2 gap-2 @xl:grid-cols-3 @xl:gap-3"}>
        {photos.map((p, i) => (
          <li key={p.url} className={view === "large" ? "mb-4 break-inside-avoid" : i === 0 && photos.length % 3 === 0 ? "col-span-2 row-span-2" : ""}>
            <button onClick={() => setOpen(i)} className="group relative block h-full w-full overflow-hidden rounded-xl bg-paper focus-visible:outline-offset-2"
              aria-label={p.caption || fill(g.photoOf, { n: i + 1, name })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.caption} loading={i < 3 ? "eager" : "lazy"} width={p.w} height={p.h}
                className={`${view === "large" ? "h-auto" : "aspect-[4/3] h-full"} w-full object-cover transition duration-300 group-hover:scale-[1.03]`} />
              {p.caption && <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-6 text-left text-sm text-white">{p.caption}</span>}
            </button>
          </li>
        ))}
      </ul>
      <dialog ref={dlg} onClose={() => setOpen(null)} aria-label={g.photos}
        className="m-auto h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-black/90"
        onKeyDown={(e) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); }}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { if (touch.current === null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); touch.current = null; }}>
        {cur && (
          <div className="flex h-full flex-col items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cur.url} alt={cur.caption} className="max-h-[80vh] max-w-full rounded-lg object-contain" />
            <p className="mt-3 min-h-6 text-center text-white">{cur.caption} <span className="text-white/60">· {open! + 1} / {photos.length}</span></p>
            <button onClick={() => setOpen(null)} aria-label={g.close} className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25">×</button>
            {photos.length > 1 && (
              <>
                <button onClick={() => step(-1)} aria-label={g.prev} className="absolute left-3 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25">‹</button>
                <button onClick={() => step(1)} aria-label={g.next} className="absolute right-3 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25">›</button>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
