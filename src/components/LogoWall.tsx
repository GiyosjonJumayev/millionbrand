"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from "react";
import { GRID } from "@/lib/config";
import { useI18n } from "@/i18n/client";
import { fill, num } from "@/i18n/config";

export type WallItem = { id: number; x: number; y: number; w: number; h: number; brandId: number; slug: string; name: string; color: string; v: number; category: string; city?: string };
/** Highlights brands of one category and/or city; the rest fade. */
export type Lens = { category?: string; city?: string } | null;
export type Rect = { x: number; y: number; w: number; h: number };
export type WallHandle = { flyTo: (r: Rect, pulse?: boolean) => void; reload: () => void };

type Props = {
  /** browse: click opens a brand. select: click places a rectangle of `size`. */
  mode?: "browse" | "select";
  size?: { w: number; h: number };
  selection?: Rect | null;
  onSelect?: (r: Rect, free: boolean) => void;
  onOpen?: (item: WallItem) => void;
  /** Optional preview logo drawn inside the selection (data URL). */
  previewLogo?: string | null;
  className?: string;
  initialSpan?: number;
  /** Centre the first view on this area. */
  focus?: Rect | null;
  lens?: Lens;
  /** Shows a full-screen button; called when it is pressed. */
  onBig?: () => void;
  big?: boolean;
};

const BUCKET = 25; // spatial index cell, in units
const TILE = 100; // server tile, in units (src/lib/wall.ts)
const TILES = GRID / TILE;
const MAX_TILES = 16; // zoomed out further than this many tiles, the overview image stands in
const FINE = 25; // fine tile for blocks under 16 units (src/lib/wall.ts)
const FINES = GRID / FINE;
const MAX_FINES = 16; // small blocks load once this few fine tiles fill the screen
type Row = [number, number, number, number, number, number, string, string, string, number, string, string];
const toItem = (r: Row): WallItem => ({ id: r[0], x: r[1], y: r[2], w: r[3], h: r[4], brandId: r[5], slug: r[6], name: r[7], color: r[8], v: r[9], category: r[10], city: r[11] });
type Data = {
  version: number; held: Rect[]; index: Map<number, WallItem[]>; ids: Set<number>;
  tiles: Set<number>; fines: Set<number>; loading: Map<string, Promise<void>>;
  /** Per coarse tile: how many small blocks it has (they come in fine tiles). */
  smallIn: Map<number, number>;
  /** The whole wall, one pixel per unit, and its alpha channel for "is this unit taken". */
  overview: HTMLCanvasElement | null; occ: Uint8ClampedArray | null;
  lens: { key: string; img: HTMLImageElement | null } | null;
};
const emptyData = (): Data => ({ version: 0, held: [], index: new Map(), ids: new Set(), tiles: new Set(), fines: new Set(), smallIn: new Map(), loading: new Map(), overview: null, occ: null, lens: null });
const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
const MIN_SCALE = 0.25, MAX_SCALE = 48;
/** Zoom slider position (0–1000) for a scale, on a log axis so each step feels the same. */
const toSlider = (s: number) => Math.round(((Math.log(s) - Math.log(MIN_SCALE)) / (Math.log(MAX_SCALE) - Math.log(MIN_SCALE))) * 1000);
const fromSlider = (p: number) => Math.exp(Math.log(MIN_SCALE) + (p / 1000) * (Math.log(MAX_SCALE) - Math.log(MIN_SCALE)));

/**
 * The interactive wall. One <canvas>, never one DOM node per logo, so it stays fast at a million units.
 * - Zoomed out: one 1000 × 1000 overview image (a pixel per unit) plus the big blocks' logos.
 * - Zoomed in: the 100 × 100 tiles on screen are fetched and drawn block by block; blocks under
 *   16 units stay overview pixels until the view is close enough to fetch their 25 × 25 fine tiles.
 * - Only placements inside the viewport are drawn (spatial buckets).
 * - Level of detail: tiny placements draw as colour, larger ones load their logo image on demand.
 */
export const LogoWall = forwardRef<WallHandle, Props>(function LogoWall(
  { mode = "browse", size = { w: 10, h: 10 }, selection, onSelect, onOpen, previewLogo, className, initialSpan = 200, focus, lens, onBig, big },
  ref
) {
  const { lang, t } = useI18n();
  const tw = t.wall;
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const view = useRef({ cx: GRID / 2, cy: GRID / 2, scale: 4 });
  const data = useRef<Data>(emptyData());
  const images = useRef(new Map<number, HTMLImageElement | "loading" | "error">());
  const raf = useRef(0);
  const pulse = useRef<{ r: Rect; until: number } | null>(null);
  const hoverRef = useRef<WallItem | null>(null);
  const ghost = useRef<Rect | null>(null);
  const seen = useRef(new Set<number>());
  const preview = useRef<HTMLImageElement | null>(null);
  const [hover, setHover] = useState<{ item: WallItem; x: number; y: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [slider, setSlider] = useState(toSlider(4));
  const props = useRef({ mode, size, selection, onSelect, onOpen, lens });
  props.current = { mode, size, selection, onSelect, onOpen, lens };

  const draw = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(paint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function sizeCanvas() {
    if (!canvas.current || !box.current) return;
    const c = canvas.current!, b = box.current!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(b.clientWidth * dpr);
    c.height = Math.round(b.clientHeight * dpr);
    c.style.width = b.clientWidth + "px";
    c.style.height = b.clientHeight + "px";
  }

  function toWorld(px: number, py: number) {
    const c = canvas.current!, v = view.current;
    const r = c.getBoundingClientRect();
    return { x: v.cx + (px - r.left - r.width / 2) / v.scale, y: v.cy + (py - r.top - r.height / 2) / v.scale };
  }

  function visible() {
    const c = canvas.current!, v = view.current;
    const w = c.clientWidth / v.scale, h = c.clientHeight / v.scale;
    return { x0: v.cx - w / 2, y0: v.cy - h / 2, x1: v.cx + w / 2, y1: v.cy + h / 2 };
  }

  function itemsIn(x0: number, y0: number, x1: number, y1: number) {
    const out = new Set<WallItem>();
    const bx0 = Math.max(0, Math.floor(x0 / BUCKET)), by0 = Math.max(0, Math.floor(y0 / BUCKET));
    const bx1 = Math.min(GRID / BUCKET - 1, Math.floor(x1 / BUCKET)), by1 = Math.min(GRID / BUCKET - 1, Math.floor(y1 / BUCKET));
    for (let by = by0; by <= by1; by++)
      for (let bx = bx0; bx <= bx1; bx++)
        for (const it of data.current.index.get(by * 1000 + bx) ?? []) if (it.x < x1 && it.x + it.w > x0 && it.y < y1 && it.y + it.h > y0) out.add(it);
    return [...out];
  }

  function image(it: WallItem) {
    const cached = images.current.get(it.brandId);
    if (cached instanceof HTMLImageElement) return cached;
    if (!cached) {
      images.current.set(it.brandId, "loading");
      const img = new Image();
      img.decoding = "async";
      img.onload = () => { images.current.set(it.brandId, img); draw(); };
      img.onerror = () => images.current.set(it.brandId, "error");
      img.src = `/api/logo/${it.brandId}?v=${it.v}`;
    }
    return null;
  }

  function paint() {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const dpr = c.width / c.clientWidth;
    const v = view.current, s = v.scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = c.clientWidth, H = c.clientHeight;
    ctx.fillStyle = "#e9edf5";
    ctx.fillRect(0, 0, W, H);
    const sx = (x: number) => (x - v.cx) * s + W / 2, sy = (y: number) => (y - v.cy) * s + H / 2;

    // The board itself
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(sx(0), sy(0), GRID * s, GRID * s);
    const vis = visible();

    // Unit grid when zoomed in, coarse 10-unit grid in the middle range
    const step = s >= 6 ? 1 : s >= 1.2 ? 10 : 100;
    ctx.strokeStyle = step === 1 ? "#eef1f7" : "#e6eaf2";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const gx0 = Math.max(0, Math.floor(vis.x0 / step) * step), gx1 = Math.min(GRID, Math.ceil(vis.x1 / step) * step);
    const gy0 = Math.max(0, Math.floor(vis.y0 / step) * step), gy1 = Math.min(GRID, Math.ceil(vis.y1 / step) * step);
    for (let x = gx0; x <= gx1; x += step) { const X = Math.round(sx(x)) + 0.5; ctx.moveTo(X, sy(gy0)); ctx.lineTo(X, sy(gy1)); }
    for (let y = gy0; y <= gy1; y += step) { const Y = Math.round(sy(y)) + 0.5; ctx.moveTo(sx(gx0), Y); ctx.lineTo(sx(gx1), Y); }
    ctx.stroke();

    // Zoomed out, or tiles still on their way: the overview image stands in for the small blocks.
    const ln = props.current.lens;
    const tilesOnScreen = tilesIn(vis.x0, vis.y0, vis.x1, vis.y1);
    const near = tilesOnScreen.length <= MAX_TILES;
    if (near && data.current.version) ensureTiles(tilesOnScreen);
    const finesNeeded = near ? smallFines(vis.x0, vis.y0, vis.x1, vis.y1) : [];
    const close = finesIn(vis.x0, vis.y0, vis.x1, vis.y1).length <= MAX_FINES;
    if (close && finesNeeded.length && data.current.version) ensureFines(finesNeeded);
    const smallMissing = finesNeeded.length > 0 && (!close || finesNeeded.some((f) => !data.current.fines.has(f)));
    if (!near || tilesOnScreen.some((t) => !data.current.tiles.has(t)) || smallMissing) {
      const ov = ln ? lensOverview(ln) : data.current.overview;
      if (ov) {
        ctx.imageSmoothingEnabled = s < 1;
        ctx.drawImage(ov, sx(0), sy(0), GRID * s, GRID * s);
        ctx.imageSmoothingEnabled = true;
      }
    }

    // Held (reserved / in review) areas
    ctx.fillStyle = "#cfd6e4";
    for (const r of data.current.held) if (r.x < vis.x1 && r.x + r.w > vis.x0 && r.y < vis.y1 && r.y + r.h > vis.y0) ctx.fillRect(sx(r.x), sy(r.y), r.w * s, r.h * s);

    // Live brands
    const inLens = (it: WallItem) => !ln || ((!ln.category || it.category === ln.category) && (!ln.city || (it.city ?? "").toLowerCase() === ln.city.toLowerCase()));
    for (const it of itemsIn(vis.x0, vis.y0, vis.x1, vis.y1)) {
      ctx.globalAlpha = inLens(it) ? 1 : 0.12;
      const X = sx(it.x), Y = sy(it.y), w = it.w * s, h = it.h * s;
      const img = w >= 7 ? image(it) : null;
      if (img) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(X, Y, w, h);
        const k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
        const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
        ctx.drawImage(img, X + (w - iw) / 2, Y + (h - ih) / 2, iw, ih);
      } else {
        ctx.fillStyle = it.color;
        ctx.fillRect(X, Y, Math.max(w, 0.8), Math.max(h, 0.8));
      }
      if (w >= 14) { ctx.strokeStyle = "rgba(11,18,32,.08)"; ctx.strokeRect(X + 0.5, Y + 0.5, w - 1, h - 1); }
    }
    ctx.globalAlpha = 1;

    // Board border
    ctx.strokeStyle = "#b9c3d6";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx(0), sy(0), GRID * s, GRID * s);

    // Hover outline
    const hv = hoverRef.current;
    if (hv && props.current.mode === "browse") {
      ctx.strokeStyle = "#1f47d6"; ctx.lineWidth = 2.5;
      ctx.strokeRect(sx(hv.x) - 1, sy(hv.y) - 1, hv.w * s + 2, hv.h * s + 2);
    }

    // Selection (chosen) and ghost (under pointer) in select mode
    const drawSel = (r: Rect, solid: boolean) => {
      const free = isFree(r);
      const X = sx(r.x), Y = sy(r.y), w = r.w * s, h = r.h * s;
      ctx.fillStyle = free ? (solid ? "rgba(31,71,214,.18)" : "rgba(31,71,214,.10)") : "rgba(220,38,38,.22)";
      ctx.fillRect(X, Y, w, h);
      if (solid && free && preview.current && w > 6) {
        const img = preview.current;
        const k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
        ctx.fillStyle = "#fff"; ctx.fillRect(X, Y, w, h);
        ctx.drawImage(img, X + (w - img.naturalWidth * k) / 2, Y + (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
      }
      ctx.setLineDash(solid ? [] : [5, 4]);
      ctx.strokeStyle = free ? "#1f47d6" : "#dc2626"; ctx.lineWidth = 2;
      ctx.strokeRect(X, Y, Math.max(w, 3), Math.max(h, 3));
      ctx.setLineDash([]);
      if (w < 10) { // keep tiny selections findable
        ctx.beginPath(); ctx.arc(X + w / 2, Y + h / 2, 14, 0, Math.PI * 2); ctx.stroke();
      }
    };
    if (props.current.mode === "select") {
      if (ghost.current) drawSel(ghost.current, false);
      if (props.current.selection) drawSel(props.current.selection, true);
    }

    // Pulse ring after a search
    const p = pulse.current;
    if (p) {
      const t = (p.until - performance.now()) / 2400;
      if (t <= 0) pulse.current = null;
      else {
        const pad = 6 + (1 - t) * 18;
        ctx.strokeStyle = `rgba(255,194,26,${t})`; ctx.lineWidth = 4;
        ctx.strokeRect(sx(p.r.x) - pad, sy(p.r.y) - pad, p.r.w * s + pad * 2, p.r.h * s + pad * 2);
        raf.current = requestAnimationFrame(paint);
      }
    }

    // Minimap
    const M = Math.min(120, W * 0.22), mx = W - M - 12, my = H - M - 12, k = M / GRID;
    ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(mx, my, M, M);
    ctx.strokeStyle = "#b9c3d6"; ctx.lineWidth = 1; ctx.strokeRect(mx + 0.5, my + 0.5, M - 1, M - 1);
    if (data.current.overview) ctx.drawImage(data.current.overview, mx, my, M, M);
    ctx.strokeStyle = "#1f47d6"; ctx.lineWidth = 1.5;
    const vx0 = Math.max(0, vis.x0), vy0 = Math.max(0, vis.y0), vx1 = Math.min(GRID, vis.x1), vy1 = Math.min(GRID, vis.y1);
    if (vx1 > vx0 && vy1 > vy0) ctx.strokeRect(mx + vx0 * k, my + vy0 * k, Math.max(2, (vx1 - vx0) * k), Math.max(2, (vy1 - vy0) * k));
  }

  function isFree(r: Rect) {
    if (r.x < 0 || r.y < 0 || r.x + r.w > GRID || r.y + r.h > GRID) return false;
    const clash = (o: Rect) => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y;
    if (itemsIn(r.x, r.y, r.x + r.w, r.y + r.h).some(clash) || data.current.held.some(clash)) return false;
    const occ = data.current.occ;
    if (occ)
      for (let y = r.y; y < r.y + r.h; y++)
        for (let x = r.x; x < r.x + r.w; x++) if (occ[(y * GRID + x) * 4 + 3]) return false;
    return true;
  }

  function tilesIn(x0: number, y0: number, x1: number, y1: number) {
    const out: number[] = [];
    const tx0 = Math.max(0, Math.floor(x0 / TILE)), ty0 = Math.max(0, Math.floor(y0 / TILE));
    const tx1 = Math.min(TILES - 1, Math.floor((x1 - 1e-6) / TILE)), ty1 = Math.min(TILES - 1, Math.floor((y1 - 1e-6) / TILE));
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) out.push(ty * TILES + tx);
    return out;
  }

  function finesIn(x0: number, y0: number, x1: number, y1: number) {
    const out: number[] = [];
    const fx0 = Math.max(0, Math.floor(x0 / FINE)), fy0 = Math.max(0, Math.floor(y0 / FINE));
    const fx1 = Math.min(FINES - 1, Math.floor((x1 - 1e-6) / FINE)), fy1 = Math.min(FINES - 1, Math.floor((y1 - 1e-6) / FINE));
    for (let fy = fy0; fy <= fy1; fy++) for (let fx = fx0; fx <= fx1; fx++) out.push(fy * FINES + fx);
    return out;
  }
  const parentTile = (f: number) => Math.floor(Math.floor(f / FINES) * FINE / TILE) * TILES + Math.floor((f % FINES) * FINE / TILE);
  /** Fine tiles in an area whose coarse tile has small blocks (or isn't loaded yet, so we don't know). */
  function smallFines(x0: number, y0: number, x1: number, y1: number) {
    const d = data.current;
    return finesIn(x0, y0, x1, y1).filter((f) => { const t = parentTile(f); return !d.tiles.has(t) || (d.smallIn.get(t) ?? 0) > 0; });
  }
  /** Everything under a point or area: its coarse tiles, then the fine tiles that have small blocks. */
  async function ensureArea(x0: number, y0: number, x1: number, y1: number) {
    await ensureTiles(tilesIn(x0, y0, x1, y1));
    await ensureFines(smallFines(x0, y0, x1, y1));
  }

  function addItems(items: WallItem[]) {
    const d = data.current;
    for (const it of items) {
      if (d.ids.has(it.id)) continue;
      d.ids.add(it.id);
      for (let by = Math.floor(it.y / BUCKET); by <= Math.floor((it.y + it.h - 1) / BUCKET); by++)
        for (let bx = Math.floor(it.x / BUCKET); bx <= Math.floor((it.x + it.w - 1) / BUCKET); bx++) {
          const k = by * 1000 + bx;
          if (!d.index.has(k)) d.index.set(k, []);
          d.index.get(k)!.push(it);
        }
    }
  }

  /** Fetches the tiles not loaded yet. Resolves when all of them are in. */
  function ensureTiles(ts: number[]) { return ensure("tile", ts); }
  function ensureFines(fs: number[]) { return ensure("fine", fs); }
  function ensure(kind: "tile" | "fine", list: number[]) {
    const d = data.current;
    const done = kind === "tile" ? d.tiles : d.fines;
    return Promise.all(list.filter((n) => !done.has(n)).map((n) => {
      const key = kind + n;
      let p = d.loading.get(key);
      if (!p) {
        p = fetch(`/api/wall/${kind}/${n}?v=${d.version}`)
          .then((r) => r.json() as Promise<{ version: number; items: Row[]; small?: number }>)
          .then((j) => {
            if (data.current !== d) return;
            if (j.version !== d.version) { reloadSoon(); return; }
            addItems(j.items.map(toItem));
            if (kind === "tile") d.smallIn.set(n, j.small ?? 0);
            done.add(n);
            draw();
          })
          .catch(() => {})
          .finally(() => d.loading.delete(key));
        d.loading.set(key, p);
      }
      return p;
    }));
  }

  /** The overview with one category or city picked out; the plain one until it arrives. */
  function lensOverview(l: NonNullable<Lens>) {
    const d = data.current;
    const key = `${l.category ?? ""}|${l.city ?? ""}`;
    if (d.lens?.key !== key) {
      const entry: Data["lens"] = { key, img: null };
      d.lens = entry;
      const q = new URLSearchParams({ v: String(d.version) });
      if (l.category) q.set("category", l.category);
      if (l.city) q.set("city", l.city.toLowerCase());
      loadImage(`/api/wall/overview?${q}`).then((img) => { entry.img = img; draw(); }).catch(() => {});
    }
    return d.lens!.img ?? d.overview;
  }

  const reloadTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function reloadSoon() { clearTimeout(reloadTimer.current); reloadTimer.current = setTimeout(load, 300); }

  function clampView() {
    const v = view.current;
    v.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale));
    v.cx = Math.min(GRID, Math.max(0, v.cx));
    v.cy = Math.min(GRID, Math.max(0, v.cy));
    setZoomPct(Math.round(v.scale * 25));
    setSlider(toSlider(v.scale));
  }

  function zoomAt(factor: number, px?: number, py?: number) {
    const c = canvas.current!, v = view.current;
    const r = c.getBoundingClientRect();
    const ax = px ?? r.left + r.width / 2, ay = py ?? r.top + r.height / 2;
    const before = toWorld(ax, ay);
    v.scale *= factor;
    clampView();
    const after = toWorld(ax, ay);
    v.cx += before.x - after.x;
    v.cy += before.y - after.y;
    clampView();
    draw();
    scheduleImpressions();
  }

  function fit(r: Rect, pad = 2.2) {
    const c = canvas.current!, v = view.current;
    v.cx = r.x + r.w / 2;
    v.cy = r.y + r.h / 2;
    v.scale = Math.min(c.clientWidth / (r.w * pad), c.clientHeight / (r.h * pad));
    clampView();
    draw();
  }

  const animTo = (target: { cx: number; cy: number; scale: number }) => {
    const v = view.current, from = { ...v }, t0 = performance.now(), dur = 650;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tick = () => {
      const t = reduce ? 1 : Math.min(1, (performance.now() - t0) / dur), e = 1 - (1 - t) ** 3;
      v.cx = from.cx + (target.cx - from.cx) * e;
      v.cy = from.cy + (target.cy - from.cy) * e;
      v.scale = Math.exp(Math.log(from.scale) + (Math.log(target.scale) - Math.log(from.scale)) * e);
      clampView();
      paint();
      if (t < 1) requestAnimationFrame(tick);
      else scheduleImpressions();
    };
    tick();
  };

  useImperativeHandle(ref, () => ({
    flyTo(r, doPulse = true) {
      const c = canvas.current!;
      const scale = Math.min(MAX_SCALE, Math.min(c.clientWidth / (Math.max(r.w, 8) * 5), c.clientHeight / (Math.max(r.h, 8) * 5)));
      if (doPulse) pulse.current = { r, until: performance.now() + 2400 };
      animTo({ cx: r.x + r.w / 2, cy: r.y + r.h / 2, scale });
    },
    reload: () => load(),
  }));

  // Impressions: brands that stayed on screen, big enough to see, counted once per visit.
  const impTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function scheduleImpressions() {
    clearTimeout(impTimer.current);
    impTimer.current = setTimeout(() => {
      if (!canvas.current) return;
      const vis = visible();
      const s = view.current.scale;
      const ids = itemsIn(vis.x0, vis.y0, vis.x1, vis.y1)
        .filter((it) => it.w * s >= 6 && !seen.current.has(it.brandId))
        .map((it) => it.brandId);
      ids.forEach((id) => seen.current.add(id));
      if (ids.length) fetch("/api/track", { method: "POST", body: JSON.stringify({ ids, type: "impression" }), keepalive: true }).catch(() => {});
    }, 1500);
  }

  async function load() {
    const res = await fetch("/api/wall", { cache: "no-store" });
    const json = (await res.json()) as { version: number; bigItems: Row[]; held: Rect[] };
    const d: Data = { ...emptyData(), version: json.version, held: json.held, overview: data.current.overview, occ: data.current.occ };
    if (d.version !== data.current.version) { d.overview = null; d.occ = null; }
    data.current = d;
    addItems(json.bigItems.map(toItem));
    setLoaded(true);
    draw();
    scheduleImpressions();
    if (!d.overview) {
      const img = await loadImage(`/api/wall/overview?v=${d.version}`).catch(() => null);
      if (!img || data.current !== d) return;
      const cv = document.createElement("canvas");
      cv.width = GRID; cv.height = GRID;
      const cx = cv.getContext("2d", { willReadFrequently: true })!;
      cx.drawImage(img, 0, 0);
      d.overview = cv;
      d.occ = cx.getImageData(0, 0, GRID, GRID).data;
      draw();
    }
  }

  useEffect(() => {
    sizeCanvas();
    const c = canvas.current!;
    view.current.scale = Math.max(MIN_SCALE, c.clientWidth / initialSpan);
    if (focus) { view.current.cx = focus.x + focus.w / 2; view.current.cy = focus.y + focus.h / 2; }
    clampView();
    load();
    const ro = new ResizeObserver(() => { if (canvas.current && box.current) { sizeCanvas(); draw(); } });
    ro.observe(box.current!);
    return () => { ro.disconnect(); clearTimeout(impTimer.current); clearTimeout(reloadTimer.current); cancelAnimationFrame(raf.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { draw(); }, [selection, mode, size, lens, draw]);
  useEffect(() => {
    if (!previewLogo) { preview.current = null; draw(); return; }
    const img = new Image();
    img.onload = () => { preview.current = img; draw(); };
    img.src = previewLogo;
  }, [previewLogo, draw]);

  // Pointer handling: drag to pan, pinch to zoom, tap/click to open or select.
  useEffect(() => {
    const c = canvas.current!;
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0, pinchDist = 0;

    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
    };
    const move = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) { hoverAt(e); return; }
      if (pointers.size === 2) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist) zoomAt(d / pinchDist, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinchDist = d; moved += 10;
        return;
      }
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      moved += Math.abs(dx) + Math.abs(dy);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (moved > 4) {
        view.current.cx -= dx / view.current.scale;
        view.current.cy -= dy / view.current.scale;
        clampView();
        draw();
        setHover(null);
      }
    };
    const up = (e: PointerEvent) => {
      const had = pointers.has(e.pointerId);
      pointers.delete(e.pointerId);
      if (!had) return;
      if (moved <= 4 && pointers.size === 0) click(e);
      else scheduleImpressions();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX, e.clientY);
    };
    const leave = () => { hoverRef.current = null; ghost.current = null; setHover(null); draw(); };

    function hoverAt(e: PointerEvent) {
      const p = toWorld(e.clientX, e.clientY);
      if (props.current.mode === "select") {
        const { w, h } = props.current.size;
        ghost.current = { x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2), w, h };
        c.style.cursor = "crosshair";
        draw();
        return;
      }
      if (data.current.version) ensureArea(p.x, p.y, p.x + 0.001, p.y + 0.001);
      const it = itemsIn(p.x, p.y, p.x + 0.001, p.y + 0.001)[0] ?? null;
      if (it !== hoverRef.current) {
        hoverRef.current = it;
        c.style.cursor = it ? "pointer" : "grab";
        draw();
      }
      const r = c.getBoundingClientRect();
      setHover(it ? { item: it, x: e.clientX - r.left, y: e.clientY - r.top } : null);
    }
    async function click(e: PointerEvent) {
      const p = toWorld(e.clientX, e.clientY);
      if (props.current.mode === "select") {
        const { w, h } = props.current.size;
        const r = { x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2), w, h };
        r.x = Math.min(GRID - w, Math.max(0, r.x));
        r.y = Math.min(GRID - h, Math.max(0, r.y));
        await ensureArea(r.x, r.y, r.x + r.w, r.y + r.h);
        props.current.onSelect?.(r, isFree(r));
        return;
      }
      await ensureArea(p.x, p.y, p.x + 0.001, p.y + 0.001);
      const it = itemsIn(p.x, p.y, p.x + 0.001, p.y + 0.001)[0];
      if (it) {
        // A tap on a tiny logo zooms in first, so people can see what they're opening.
        if (it.w * view.current.scale < 16 && e.pointerType !== "mouse") { animTo({ cx: it.x + it.w / 2, cy: it.y + it.h / 2, scale: Math.min(MAX_SCALE, 60 / it.w) }); return; }
        fetch("/api/track", { method: "POST", body: JSON.stringify({ ids: [it.brandId], type: "wall_click" }), keepalive: true }).catch(() => {});
        props.current.onOpen?.(it);
      }
    }

    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("pointerleave", leave);
    c.addEventListener("wheel", wheel, { passive: false });
    return () => {
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
      c.removeEventListener("pointerleave", leave);
      c.removeEventListener("wheel", wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const key = (e: React.KeyboardEvent) => {
    const v = view.current, d = 60 / v.scale;
    const moves: Record<string, () => void> = {
      ArrowLeft: () => (v.cx -= d), ArrowRight: () => (v.cx += d), ArrowUp: () => (v.cy -= d), ArrowDown: () => (v.cy += d),
      "+": () => zoomAt(1.4), "=": () => zoomAt(1.4), "-": () => zoomAt(1 / 1.4),
    };
    if (moves[e.key]) { e.preventDefault(); moves[e.key](); clampView(); draw(); }
  };

  return (
    <div ref={box} className={`relative touch-none select-none overflow-hidden ${className ?? ""}`} tabIndex={0} onKeyDown={key}
      role="application" aria-label={tw.aria}>
      <canvas ref={canvas} className="block h-full w-full" style={{ cursor: mode === "select" ? "crosshair" : "grab" }} />
      {!loaded && <div className="absolute inset-0 grid place-items-center text-muted">{tw.loading}</div>}
      {hover && mode === "browse" && (
        <div className="pointer-events-none absolute z-10 flex w-64 items-center gap-3 rounded-xl bg-ink p-2.5 pr-3 text-sm text-white shadow-xl"
          style={{ left: Math.max(8, Math.min(hover.x + 14, (box.current?.clientWidth ?? 400) - 268)), top: Math.min(hover.y + 14, (box.current?.clientHeight ?? 400) - 90) }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/logo/${hover.item.brandId}?v=${hover.item.v}`} alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain" />
          <div className="min-w-0">
            <div className="truncate font-semibold">{hover.item.name}</div>
            <div className="truncate text-white/75">{(t.categories as Record<string, string>)[hover.item.category] ?? ""}{hover.item.city ? ` · ${hover.item.city}` : ""}</div>
            <div className="text-white/60">{fill(tw.units, { n: num(hover.item.w * hover.item.h, lang) })}</div>
          </div>
        </div>
      )}
      <div className="absolute left-3 top-3 flex flex-col overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <button aria-label={tw.zoomIn} className="grid h-11 w-11 place-items-center text-xl hover:bg-paper" onClick={() => zoomAt(1.6)}>+</button>
        <button aria-label={tw.zoomOut} className="grid h-11 w-11 place-items-center border-t border-line text-xl hover:bg-paper" onClick={() => zoomAt(1 / 1.6)}>−</button>
        <button aria-label={tw.whole} title={tw.whole} className="grid h-11 w-11 place-items-center border-t border-line hover:bg-paper" onClick={() => fit({ x: 0, y: 0, w: GRID, h: GRID }, 1.08)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
        </button>
        {onBig && (
          <button aria-label={big ? tw.smaller : tw.bigger} title={big ? tw.smaller : tw.bigger} aria-pressed={!!big} className="grid h-11 w-11 place-items-center border-t border-line hover:bg-paper" onClick={onBig}>
            {big
              ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>
              : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3h7M3 3v7M21 3h-7M21 3v7M3 21h7M3 21v-7M21 21h-7M21 21v-7" /></svg>}
          </button>
        )}
      </div>
      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full border border-line bg-white/95 py-1 pl-1 pr-3 text-xs text-muted shadow-sm">
        <button aria-label={tw.zoomOut} className="grid h-8 w-8 place-items-center rounded-full text-base text-ink hover:bg-paper" onClick={() => zoomAt(1 / 1.4)}>−</button>
        <label className="sr-only" htmlFor={`zoom-${mode}`}>{tw.zoomSlider}</label>
        <input id={`zoom-${mode}`} type="range" min={0} max={1000} value={slider} className="w-24 accent-brand-600 sm:w-36"
          aria-valuetext={fill(tw.zoom, { n: zoomPct })}
          onChange={(e) => zoomAt(fromSlider(Number(e.target.value)) / view.current.scale)} />
        <button aria-label={tw.zoomIn} className="grid h-8 w-8 place-items-center rounded-full text-base text-ink hover:bg-paper" onClick={() => zoomAt(1.4)}>+</button>
        <span className="tabular-nums" aria-live="polite">{fill(tw.zoom, { n: zoomPct })}</span>
      </div>
    </div>
  );
});
