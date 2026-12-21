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
  const [searched, setSearched] = useState(false);
  const [big, setBig] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  // The business type filter is the category lens: it narrows the search and highlights that type on the wall.
  const type = lens?.category ?? "";

  useEffect(() => {
    if (!q.trim()) { setHits([]); setSearched(false); return; }
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/brands?limit=6&q=${encodeURIComponent(q)}${type ? `&category=${encodeURIComponent(type)}` : ""}`);
      if (res.ok) { setHits((await res.json()).rows); setActive(0); setSearched(true); }
    }, 180);
    return () => clearTimeout(timer);
  }, [q, type]);

  // Full screen: the browser's own full screen where it exists, a fixed overlay everywhere else (iPhone).
  async function toggleBig() {
    const el = frame.current;
    if (!big) {
      setBig(true);
      if (el?.requestFullscreen) await el.requestFullscreen().catch(() => {});
    } else {
      setBig(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    }
  }
  useEffect(() => {
    const sync = () => { if (!document.fullscreenElement) setBig(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setBig(false); };
    document.addEventListener("fullscreenchange", sync);
    window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("fullscreenchange", sync); window.removeEventListener("keydown", esc); };
  }, []);
  useEffect(() => {
    document.body.style.overflow = big ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [big]);

  useEffect(() => {
    if (!localStorage.getItem("mb_hint")) setHint(true);
  }, []);
  const closeHint = () => { setHint(false); localStorage.setItem("mb_hint", "1"); };

  // Deep link from a brand page: /?at=slug
  useEffect(() => {
    if (!at) return;
    fetch(`/api/wall/find?slug=${encodeURIComponent(at)}`).then((r) => (r.ok ? r.json() : null)).then((p) => {
      if (p) setTimeout(() => wall.current?.flyTo(p), 300);
    }).catch(() => {});
  }, [at]);

  async function go(h: Hit) {
    setOpen(false);
    setQ(h.name);
    const res = await fetch(`/api/wall/find?slug=${encodeURIComponent(h.slug)}`);
    const p = res.ok ? await res.json() : null;
    if (p) wall.current?.flyTo(p);
    else router.push(href(`/b/${h.slug}`));
  }

  const chip = (active: boolean) =>
    `shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${active ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white hover:bg-paper"}`;
  const cat = t.categories as Record<string, string>;
  const all = `/brands?q=${encodeURIComponent(q)}${type ? `&category=${type}` : ""}`;
  return (
    <div ref={frame} className={big ? "fixed inset-0 z-[70] flex flex-col bg-white" : ""}>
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
    <div className={`relative ${big ? "min-h-0 flex-1" : ""}`}>
      <LogoWall ref={wall} lens={lens} className={big ? "h-full bg-paper" : "h-[62vh] min-h-[420px] max-h-[760px] bg-paper"}
        onOpen={(it) => { closeHint(); setBig(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); router.push(href(`/b/${it.slug}`)); }}
        initialSpan={190} onBig={toggleBig} big={big} />
      {hint && (
        <div className="absolute bottom-4 left-1/2 z-20 w-[min(420px,calc(100%-32px))] -translate-x-1/2 rounded-2xl bg-ink p-4 text-white shadow-xl" role="dialog" aria-labelledby="hint-title">
          <p id="hint-title" className="font-semibold">{t.wall.hintTitle}</p>
          <p className="mt-1 text-[15px] text-white/80">{t.wall.hint}</p>
          <button className="btn btn-sun mt-3 !min-h-10" onClick={closeHint}>{t.wall.hintOk}</button>
        </div>
      )}
      <div className="absolute left-[68px] right-3 top-3 z-20 sm:left-1/2 sm:right-auto sm:w-[min(520px,calc(100%-140px))] sm:-translate-x-1/2">
        <div className="flex items-center rounded-full border border-line bg-white shadow-md focus-within:ring-2 focus-within:ring-brand-200">
        <label htmlFor="walltype" className="sr-only">{t.wall.type}</label>
        <select id="walltype" value={type} onChange={(e) => setLens(e.target.value ? { category: e.target.value } : null)}
          className="h-11 max-w-[42%] shrink-0 cursor-pointer truncate rounded-l-full border-r border-line bg-paper pl-3 pr-1 text-sm font-medium outline-none">
          <option value="">{t.wall.allTypes}</option>
          {categories.filter((c) => c.n > 0).map((c) => <option key={c.slug} value={c.slug}>{cat[c.slug]}</option>)}
        </select>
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
          className="h-11 min-w-0 flex-1 rounded-r-full bg-transparent px-3 text-[16px] outline-none"
          autoComplete="off"
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls="wallq-list"
          type="search"
        />
        </div>
        {open && hits.length > 0 && (
          <ul id="wallq-list" role="listbox" className="mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
            {hits.map((h, i) => (
              <li key={h.slug} role="option" aria-selected={i === active}>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => go(h)} className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === active ? "bg-brand-50" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={h.logo} alt="" className="h-9 w-9 rounded-md border border-line object-contain" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{h.name}</span>
                    <span className="block truncate text-sm text-muted">{[cat[h.category], h.city].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="ml-auto text-sm text-brand-600">{t.wall.show}</span>
                </button>
              </li>
            ))}
            <li><a href={href(all)} onMouseDown={(e) => e.preventDefault()} className="block border-t border-line px-3 py-2.5 text-sm font-semibold text-brand-600 hover:bg-paper">{t.wall.allResults}</a></li>
          </ul>
        )}
        {open && searched && hits.length === 0 && (
          <div role="status" className="mt-2 rounded-2xl border border-line bg-white px-4 py-3 text-[15px] shadow-xl">
            <p className="font-semibold">{t.wall.noHits}</p>
            <p className="mt-0.5 text-muted">{type ? t.wall.noHitsType : t.wall.noHitsText}</p>
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
