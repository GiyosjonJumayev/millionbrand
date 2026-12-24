import type { PageType } from "@/lib/design";

/** A tiny drawing of each page type's arrangement. */
export function Sketch({ type }: { type: PageType }) {
  const R = (x: number, y: number, w: number, h: number, o = 1, r = 2) => <rect key={`${x}-${y}-${w}`} x={x} y={y} width={w} height={h} rx={r} fill="currentColor" opacity={o} />;
  const s: Record<PageType, React.ReactNode[]> = {
    company: [R(0, 0, 120, 26, 0.9), R(8, 33, 68, 4, 0.5), R(8, 41, 60, 4, 0.3), R(8, 50, 30, 16, 0.3), R(42, 50, 30, 16, 0.3), R(84, 33, 30, 33, 0.5)],
    shop: [R(0, 0, 120, 16, 0.9), ...[0, 1, 2].flatMap((i) => [R(8 + i * 36, 22, 31, 19, 0.35), R(8 + i * 36, 47, 31, 19, 0.35)])],
    menu: [R(0, 0, 120, 16, 0.9), ...[0, 1, 2, 3, 4].flatMap((i) => [R(8, 23 + i * 9, 52, 4, 0.5), R(98, 23 + i * 9, 14, 4, 0.9)])],
    services: [R(8, 9, 44, 6, 0.9), R(8, 20, 38, 4, 0.4), R(8, 29, 22, 8, 0.9), R(62, 7, 50, 32, 0.35), R(8, 47, 50, 19, 0.25), R(62, 47, 50, 19, 0.25)],
    portfolio: [R(52, 4, 16, 12, 0.9), R(40, 20, 40, 3, 0.4), R(8, 28, 50, 38, 0.4), R(62, 28, 50, 17, 0.4), R(62, 49, 50, 17, 0.4)],
    event: [R(0, 0, 120, 38, 0.9), ...[0, 1, 2, 3].map((i) => R(18 + i * 22, 45, 17, 14, 0.5)), R(18, 63, 83, 4, 0.3)],
    links: [R(52, 4, 16, 14, 0.9, 8), ...[0, 1, 2, 3].map((i) => R(30, 24 + i * 11, 60, 8, i ? 0.35 : 0.9, 4))],
    showcase: [R(0, 0, 120, 70, 0.9)],
    landing: [R(8, 7, 48, 7, 0.9), R(8, 18, 40, 4, 0.4), R(8, 27, 26, 9, 0.9), R(66, 5, 46, 34, 0.35), R(8, 46, 104, 20, 0.6)],
  };
  return <svg viewBox="0 0 120 70" className="w-full rounded-md bg-paper text-brand-600" aria-hidden="true">{s[type]}{type === "showcase" && <rect x="34" y="42" width="52" height="8" rx="2" fill="#fff" />}</svg>;
}
