"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { LogoWall, type WallHandle } from "./LogoWall";

type Hit = { slug: string; name: string; category: string; city: string; country: string; logo: string };

/** The home page wall with a "find on the wall" search that flies to a brand. */
export function WallExplorer() {
  const router = useRouter();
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

  async function go(h: Hit) {
    setOpen(false);
    setQ(h.name);
    const res = await fetch("/api/wall");
    const { live } = await res.json();
    const p = live.find((x: { slug: string }) => x.slug === h.slug);
    if (p) wall.current?.flyTo(p);
    else router.push(href(`/b/${h.slug}`));
  }

  return (
    <div className="relative">
      <LogoWall ref={wall} className="h-[62vh] min-h-[420px] max-h-[760px] bg-paper" onOpen={(it) => router.push(href(`/b/${it.slug}`))} initialSpan={190} />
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
  );
}
