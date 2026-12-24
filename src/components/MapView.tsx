"use client";

import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { useI18n } from "@/i18n/client";
import { fill, num } from "@/i18n/config";

type Point = { id: number; slug: string; name: string; category: string; city: string; lat: number; lng: number; exact: boolean; logo: string; unclaimed?: boolean; km?: number };
const TILES = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The brand map: logo pins, a list beside it, business type and name filters, and "near me", which asks the
 * browser for the visitor's position and sorts brands by distance. The position is never stored.
 */
export function MapView({ categories, focus }: { categories: { slug: string; n: number }[]; focus?: string }) {
  const { t, lang, href } = useI18n();
  const g = t.map;
  const cat = t.categories as Record<string, string>;
  const el = useRef<HTMLDivElement>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const markers = useRef(new Map<string, Leaflet.Marker>());
  const [points, setPoints] = useState<Point[]>([]);
  const [total, setTotal] = useState(0);
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [near, setNear] = useState<{ lat: number; lng: number } | null>(null);
  const [geo, setGeo] = useState<"idle" | "asking" | "denied" | "on">("idle");
  const [active, setActive] = useState<string | null>(focus ?? null);
  const focused = useRef(false);
  const [ready, setReady] = useState(false);

  // Leaflet touches window, so it loads in the browser only.
  useEffect(() => {
    let alive = true;
    import("leaflet").then((mod) => {
      if (!alive || !el.current || map.current) return;
      const Lf = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      L.current = Lf;
      const m = Lf.map(el.current, { zoomControl: false, worldCopyJump: true }).setView([41.3111, 69.2797], 11);
      Lf.control.zoom({ zoomInTitle: t.wall.zoomIn, zoomOutTitle: t.wall.zoomOut }).addTo(m);
      Lf.tileLayer(TILES, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(m);
      layer.current = Lf.layerGroup().addTo(m);
      map.current = m;
      drawRef.current(pointsRef.current);
      setReady(true);
    });
    return () => { alive = false; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pointsRef = useRef<Point[]>([]);
  const draw = useCallback((pts: Point[]) => {
    const Lf = L.current, m = map.current, lay = layer.current;
    if (!Lf || !m || !lay) return;
    m.closePopup();
    lay.clearLayers();
    markers.current.clear();
    for (const p of pts) {
      const icon = Lf.divIcon({
        className: "",
        iconSize: [40, 40], iconAnchor: [20, 40], popupAnchor: [0, -36],
        html: `<span class="mb-pin${p.exact ? "" : " mb-pin-approx"}" data-slug="${esc(p.slug)}"><img src="${esc(p.logo)}" alt="" width="32" height="32" loading="lazy"></span>`,
      });
      const mk = Lf.marker([p.lat, p.lng], { icon, title: p.name, keyboard: true }).addTo(lay);
      mk.bindPopup(
        `<div class="mb-pop"><strong>${esc(p.name)}</strong><span>${esc([cat[p.category], p.city].filter(Boolean).join(" · "))}</span>` +
        `${p.km != null ? `<span>${esc(fill(g.away, { km: num(p.km, lang) }))}</span>` : ""}${p.exact ? "" : `<em>${esc(g.approx)}</em>`}${p.unclaimed ? `<em>${esc(t.listings.badge)}</em>` : ""}` +
        `<a href="${esc(href(`/b/${p.slug}`))}">${esc(g.open)}</a></div>`
      );
      mk.on("click", () => setActive(p.slug));
      markers.current.set(p.slug, mk);
    }
  }, [cat, g, href, lang, t]);
  // The loader below reads the latest draw through a ref, so a new draw (on every render) never refetches.
  const drawRef = useRef(draw);
  useEffect(() => { drawRef.current = draw; }, [draw]);

  // Load points whenever a filter or the position changes.
  useEffect(() => {
    if (type || q || near) focused.current = true;
    const ctl = new AbortController();
    const qs = new URLSearchParams();
    if (type) qs.set("category", type);
    if (q.trim()) qs.set("q", q.trim());
    if (near) { qs.set("lat", String(near.lat)); qs.set("lng", String(near.lng)); }
    const timer = setTimeout(() => {
      fetch(`/api/map?${qs}`, { signal: ctl.signal }).then((r) => r.json()).then((j: { points: Point[]; total: number }) => {
        pointsRef.current = j.points;
        setPoints(j.points);
        setTotal(j.total);
        drawRef.current(j.points);
        const m = map.current, Lf = L.current;
        if (!m || !Lf || !j.points.length) return;
        // A link to one brand keeps its pin open until the visitor picks a filter of their own.
        if (focus && !focused.current) {
          const f = j.points.find((p) => p.slug === focus);
          if (f) { m.setView([f.lat, f.lng], 16); markers.current.get(f.slug)?.openPopup(); return; }
        }
        if (near) m.setView([near.lat, near.lng], 13);
        else if (type || q.trim()) m.fitBounds(Lf.latLngBounds(j.points.slice(0, 300).map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 15 });
      }).catch(() => {});
    }, q ? 250 : 0);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [type, q, near, focus, ready]);

  function nearMe() {
    if (near) { setNear(null); setGeo("idle"); return; }
    if (!navigator.geolocation) { setGeo("denied"); return; }
    setGeo("asking");
    navigator.geolocation.getCurrentPosition(
      (pos) => { setNear({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setGeo("on"); },
      () => setGeo("denied"),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  function show(p: Point) {
    setActive(p.slug);
    map.current?.setView([p.lat, p.lng], Math.max(map.current.getZoom(), 15));
    markers.current.get(p.slug)?.openPopup();
  }

  return (
    <div className="grid grid-cols-1 gap-0 lg:grid-cols-[380px_minmax(0,1fr)]">
      <aside className="order-2 min-w-0 border-line lg:order-1 lg:h-[calc(100vh-64px)] lg:overflow-y-auto lg:border-r">
        <div className="sticky top-0 z-10 space-y-2 border-b border-line bg-white p-4">
          <div className="flex gap-2">
            <label htmlFor="mapq" className="sr-only">{g.search}</label>
            <input id="mapq" type="search" className="input min-w-0" placeholder={g.search} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <label htmlFor="maptype" className="sr-only">{t.wall.type}</label>
            <select id="maptype" className="input min-w-0" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">{t.wall.allTypes}</option>
              {categories.filter((c) => c.n > 0).map((c) => <option key={c.slug} value={c.slug}>{cat[c.slug]}</option>)}
            </select>
            <button type="button" onClick={nearMe} aria-pressed={!!near} data-testid="near-me"
              className={`btn shrink-0 gap-1.5 ${near ? "bg-ink text-white" : "btn-ghost"}`}>
              <span aria-hidden="true">⌖</span>{near ? g.nearOn : g.near}
            </button>
          </div>
          <p role="status" className="text-sm text-muted">
            {geo === "asking" ? g.asking : geo === "denied" ? g.denied : near ? fill(g.nearCount, { n: num(total, lang) }) : fill(g.count, { n: num(total, lang) })}
          </p>
        </div>
        {points.length === 0 ? (
          <p className="p-6 text-center text-muted">{g.empty}</p>
        ) : (
          <ul className="divide-y divide-line" data-testid="map-list">
            {points.slice(0, 200).map((p) => (
              <li key={p.slug}>
                <button onClick={() => show(p)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper ${active === p.slug ? "bg-brand-50" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.logo} alt="" width={40} height={40} loading="lazy" className="h-10 w-10 shrink-0 rounded-lg border border-line object-contain" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="block truncate text-sm text-muted">{[cat[p.category], p.city].filter(Boolean).join(" · ")}{p.exact ? "" : ` · ${g.approxShort}`}{p.unclaimed ? ` · ${t.listings.badge}` : ""}</span>
                  </span>
                  {p.km != null && <span className="shrink-0 text-sm font-semibold text-brand-700" data-testid="km">{fill(g.km, { km: num(p.km, lang) })}</span>}
                </button>
                {active === p.slug && <Link href={href(`/b/${p.slug}`)} className="block px-4 pb-3 pl-[68px] text-sm font-semibold text-brand-600 hover:underline">{g.open} →</Link>}
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="relative order-1 h-[55vh] lg:order-2 lg:h-[calc(100vh-64px)]">
        <div ref={el} className="h-full w-full bg-paper" role="region" aria-label={g.title} data-testid="map" />
      </div>
    </div>
  );
}
