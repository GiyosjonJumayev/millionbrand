"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type * as Leaflet from "leaflet";
import { useI18n } from "@/i18n/client";

const TILES = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

/** The owner drops a pin where the business is, so it shows exactly there on the map and in "near me". */
export function LocationPicker({ brandId, lat, lng, center }: { brandId: number; lat: number | null; lng: number | null; center: [number, number] | null }) {
  const { t } = useI18n();
  const g = t.map;
  const router = useRouter();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const pin = useRef<Leaflet.Marker | null>(null);
  const Lr = useRef<typeof Leaflet | null>(null);
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(lat != null && lng != null ? { lat, lng } : null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const place = (p: { lat: number; lng: number }) => {
    const Lf = Lr.current, m = map.current;
    if (!Lf || !m) return;
    if (!pin.current) {
      pin.current = Lf.marker([p.lat, p.lng], { draggable: true, icon: Lf.divIcon({ className: "", iconSize: [40, 40], iconAnchor: [20, 40], html: '<span class="mb-pin"></span>' }) }).addTo(m);
      pin.current.on("dragend", () => { const ll = pin.current!.getLatLng(); setPos({ lat: ll.lat, lng: ll.lng }); });
    } else pin.current.setLatLng([p.lat, p.lng]);
    setPos(p);
    setMsg(null);
  };

  useEffect(() => {
    let alive = true;
    import("leaflet").then((mod) => {
      if (!alive || !el.current || map.current) return;
      const Lf = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      Lr.current = Lf;
      const start: [number, number] = lat != null && lng != null ? [lat, lng] : center ?? [41.3111, 69.2797];
      const m = Lf.map(el.current, { zoomControl: false }).setView(start, lat != null ? 16 : 12);
      Lf.control.zoom({ zoomInTitle: t.wall.zoomIn, zoomOutTitle: t.wall.zoomOut }).addTo(m);
      Lf.tileLayer(TILES, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(m);
      m.on("click", (e: Leaflet.LeafletMouseEvent) => place({ lat: e.latlng.lat, lng: e.latlng.lng }));
      map.current = m;
      if (lat != null && lng != null) place({ lat, lng });
    });
    return () => { alive = false; map.current?.remove(); map.current = null; pin.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function mine() {
    navigator.geolocation?.getCurrentPosition(
      (p) => { const v = { lat: p.coords.latitude, lng: p.coords.longitude }; place(v); map.current?.setView([v.lat, v.lng], 17); },
      () => setMsg({ ok: false, text: g.denied }),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function save(clear = false) {
    setBusy(true);
    const res = await fetch(`/api/brands/${brandId}/location`, { method: "PUT", body: JSON.stringify(clear ? { lat: null, lng: null } : pos) });
    setBusy(false);
    if (res.ok) {
      if (clear) { pin.current?.remove(); pin.current = null; setPos(null); }
      setMsg({ ok: true, text: clear ? g.pinRemoved : g.pinSaved });
      router.refresh();
    } else setMsg({ ok: false, text: (await res.json().catch(() => ({}))).error ?? t.page.failed });
  }

  return (
    <section className="card mx-auto mt-6 max-w-5xl overflow-hidden" aria-labelledby="pg-map">
      <div className="p-5">
        <h2 id="pg-map" className="font-display text-xl font-bold">{g.pinTitle}</h2>
        <p className="text-sm text-muted">{g.pinHint}</p>
      </div>
      <div ref={el} className="h-80 w-full bg-paper" data-testid="pin-map" />
      <div className="flex flex-wrap items-center gap-3 p-5">
        <button type="button" className="btn btn-ghost" onClick={mine}>⌖ {g.useMine}</button>
        <button type="button" className="btn btn-primary" disabled={!pos || busy} onClick={() => save()} data-testid="pin-save">{g.pinSave}</button>
        {lat != null && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => save(true)}>{g.pinRemove}</button>}
        {pos && <span className="text-sm text-muted tabular-nums">{pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}</span>}
        {msg && <p role={msg.ok ? "status" : "alert"} className={`w-full text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
      </div>
    </section>
  );
}
