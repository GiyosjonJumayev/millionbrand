import { audit, db } from "./db";
import { HttpError } from "./auth";
import type { Brand } from "./brands";
import { planOf } from "./pages";

/**
 * Campaign links (Page Pro): one link or QR code per advert, such as an Instagram post, a flyer or a radio spot.
 * Each counts the visits it brings and how many of those visitors got in touch.
 */
export type Campaign = { id: number; code: string; name: string; visits: number; leads: number; created_at: string };
export const CODE = /^[a-z0-9-]{1,40}$/;
const MAX = 50;

export const campaignsOf = (brandId: number) =>
  db().prepare("SELECT id, code, name, visits, leads, created_at FROM page_campaigns WHERE brand_id = ? ORDER BY id DESC").all(brandId) as Campaign[];

const count = (col: "visits" | "leads", brandId: number, code: unknown) => {
  if (typeof code === "string" && CODE.test(code)) db().prepare(`UPDATE page_campaigns SET ${col} = ${col} + 1 WHERE brand_id = ? AND code = ?`).run(brandId, code);
};
export const campaignVisit = (brandId: number, code: unknown) => count("visits", brandId, code);
export const campaignLead = (brandId: number, code: unknown) => count("leads", brandId, code);

export function addCampaign(b: Brand, userId: number, rawName: unknown) {
  if (planOf(b) !== "pro") throw new HttpError(403, "Campaign links come with Page Pro.");
  const name = String(rawName ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60);
  if (name.length < 2) throw new HttpError(400, "Give the campaign a name.");
  const all = campaignsOf(b.id);
  if (all.length >= MAX) throw new HttpError(400, "A page can have up to 50 campaign links. Remove one first.");
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "c";
  let code = base;
  for (let i = 2; all.some((c) => c.code === code); i++) code = `${base}-${i}`;
  db().prepare("INSERT INTO page_campaigns (brand_id, code, name) VALUES (?,?,?)").run(b.id, code, name);
  audit(userId, "campaign_add", "brand", b.id, { code });
}

export function removeCampaign(brandId: number, userId: number, id: number) {
  if (!db().prepare("DELETE FROM page_campaigns WHERE id = ? AND brand_id = ?").run(id, brandId).changes) throw new HttpError(404, "Not available.");
  audit(userId, "campaign_delete", "brand", brandId, { id });
}
