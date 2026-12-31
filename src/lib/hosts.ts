import { db } from "./db";

/*
 * Which web address a request came to. Most come to the main site. A page can also have its owner's own address
 * (lib/domains.ts), and there only that page is shown: no signing in, no dashboard, no other brands.
 */

const bare = (host: string) => host.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");

/** The main site's host, without "www.". Empty when SITE_URL isn't set. */
export function siteHost(): string {
  try { return bare(new URL(process.env.SITE_URL!).host).replace(/^www\./, ""); } catch { return ""; }
}

export type OwnAddress = { brandId: number; host: string; slug: string; token: string; show: boolean };

/**
 * The page whose own address this is, or null on the main site. `show` is false when the address was given up, isn't
 * paid for or the page isn't public: visitors then go to the main site instead.
 */
export function ownAddress(header: string | null): OwnAddress | null {
  const host = bare(header ?? "");
  if (!host || host === "localhost" || host.replace(/^www\./, "") === siteHost()) return null;
  const r = db().prepare(
    `SELECT b.id brandId, a.host, b.slug, a.token, (a.status != 'removing' AND b.status = 'live' AND COALESCE(b.address_until, '') > datetime('now')) show
     FROM brand_addresses a JOIN brands b ON b.id = a.brand_id WHERE a.host = ? AND a.status IN ('records','live','removing')`
  ).get(host) as (Omit<OwnAddress, "show"> & { show: number }) | undefined;
  return r ? { ...r, show: !!r.show } : null;
}

/** "https://www.mybrand.uz" when the page can be opened there now. */
export function ownUrl(brandId: number): string | null {
  const r = db().prepare(
    "SELECT a.host FROM brand_addresses a JOIN brands b ON b.id = a.brand_id WHERE a.brand_id = ? AND a.status = 'live' AND a.down_since IS NULL AND b.status = 'live' AND b.address_until > datetime('now')"
  ).get(brandId) as { host: string } | undefined;
  return r ? `https://${r.host}` : null;
}
