"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { LogoWall, type Lens, type WallHandle } from "./LogoWall";

type Hit = { slug: string; name: string; category: string; city: string; country: string; logo: string };

/**
 * The home page wall: "find on the wall" search, category and city lenses,
 * ?at=slug deep links that fly to a brand, and a one-time hint for first visitors.
 */
export function WallExplorer({ categories, cities }: { categories: { slug: string; n: number }[]; cities: { city: string; n: number }[] }) {
  const router = useRouter();
  const at = useSearchParams().get("at");
  const [lens, setLens] = useState<Lens>(null);
  const [hint, setHint] = useState(false);
  const { t, href } = useI18n();
  const wall = useRef<WallHandle>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/brands?limit=6&q=${encodeURIComponent(q)}`);
      if (res.ok) { setHits((await res.json()).rows); setActive(0); }
    }, 180);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    if (!localStorage.getItem("mb_hint")) setHint(true);
  }, []);
  const closeHint = () => { setHint(false); localStorage.setItem("mb_hint", "1"); };

  // Deep link from a brand page: /?at=slug
  useEffect(() => {
    if (!at) return;
    fetch("/api/wall").then((r) => r.json()).then(({ live }) => {
      const p = live.find((x: { slug: string }) => x.slug === at);
      if (p) setTimeout(() => wall.current?.flyTo(p), 300);
    });
  }, [at]);

  async function go(h: Hit) {
    setOpen(false);
    setQ(h.name);
    const res = await fetch("/api/wall");
    const { live } = await res.json();
    const p = live.find((x: { slug: string }) => x.slug === h.slug);
    if (p) wall.current?.flyTo(p);
    else router.push(href(`/b/${h.slug}`));
  }

  const chip = (active: boolean) =>
    `shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${active ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white hover:bg-paper"}`;
  const cat = t.categories as Record<string, string>;
  return (
    <div>
    <div className="flex items-center gap-2 overflow-x-auto border-b border-line px-[max(16px,4vw)] py-2.5" role="toolbar" aria-label={t.wall.lens}>
      <span className="shrink-0 text-sm text-muted">{t.wall.lens}:</span>
      <button className={chip(!lens)} aria-pressed={!lens} onClick={() => setLens(null)}>{t.wall.everything}</button>
      {categories.filter((c) => c.n > 0).map((c) => (
        <button key={c.slug} className={chip(lens?.category === c.slug)} aria-pressed={lens?.category === c.slug}
          onClick={() => setLens(lens?.category === c.slug ? null : { category: c.slug })}>{cat[c.slug]}</button>
      ))}
      {cities.length > 0 && <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden="true" />}
      {cities.map((c) => (
        <button key={c.city} className={chip(lens?.city === c.city)} aria-pressed={lens?.city === c.city}
          onClick={() => setLens(lens?.city === c.city ? null : { city: c.city })}>📍 {c.city}</button>
      ))}
    </div>
    <div className="relative">
      <LogoWall ref={wall} lens={lens} className="h-[62vh] min-h-[420px] max-h-[760px] bg-paper" onOpen={(it) => { closeHint(); router.push(href(`/b/${it.slug}`)); }} initialSpan={190} />
      {hint && (
        <div className="absolute bottom-4 left-1/2 z-20 w-[min(420px,calc(100%-32px))] -translate-x-1/2 rounded-2xl bg-ink p-4 text-white shadow-xl" role="dialog" aria-labelledby="hint-title">
          <p id="hint-title" className="font-semibold">{t.wall.hintTitle}</p>
          <p className="mt-1 text-[15px] text-white/80">{t.wall.hint}</p>
          <button className="btn btn-sun mt-3 !min-h-10" onClick={closeHint}>{t.wall.hintOk}</button>
        </div>
      )}
      <div className="absolute left-1/2 top-3 z-20 w-[min(440px,calc(100%-140px))] -translate-x-1/2">
        <label htmlFor="wallq" className="sr-only">{t.wall.find}</label>
        <input
          id="wallq"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === "Enter" && hits[active]) go(hits[active]);
          }}
          placeholder={t.wall.find}
          className="input !rounded-full !pl-4 shadow-md"
          autoComplete="off"
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls="wallq-list"
        />
        {open && hits.length > 0 && (
          <ul id="wallq-list" role="listbox" className="mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
            {hits.map((h, i) => (
              <li key={h.slug} role="option" aria-selected={i === active}>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => go(h)} className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === active ? "bg-brand-50" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={h.logo} alt="" className="h-9 w-9 rounded-md border border-line object-contain" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{h.name}</span>
                    <span className="block truncate text-sm text-muted">{h.city}{h.city && h.country ? ", " : ""}{h.country}</span>
                  </span>
                  <span className="ml-auto text-sm text-brand-600">{t.wall.show}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
    </div>
  );
}
