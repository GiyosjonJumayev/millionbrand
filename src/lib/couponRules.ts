/** Coupon rules shared by the server and the browser. No database here. */

/** How many days a coupon can be good for after it is taken. */
export const COUPON_DAYS = [1, 3, 7, 14, 30, 60, 90] as const;

/** What the shop's phone shows about a scanned coupon. */
export type TillCoupon = { code: string; title: string; details: string; until: string; usedAt: string | null; amount: number | null; state: "ok" | "used" | "expired" };

/** "abcd efgh", "ABCD-EFGH" or the whole link in the QR code -> "ABCDEFGH". Null when it isn't a coupon. */
export function cleanCode(v: unknown): string | null {
  const s = String(v ?? "").trim();
  const link = /\/coupon\/([A-Za-z2-9]{8})(?:[/?#]|$)/.exec(s);
  const c = (link ? link[1] : s.replace(/[\s-]/g, "")).toUpperCase();
  return /^[A-HJ-KMNP-Z2-9]{8}$/.test(c) ? c : null;
}
export const showCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
export const showDate = (d: string) => d.slice(0, 10).split("-").reverse().join(".");
