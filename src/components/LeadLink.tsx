"use client";

export type LeadTap = "whatsapp" | "call" | "website" | "map" | "telegram" | "link";

/** The campaign link this visitor came by (?c=…), if any, so the owner sees which advert brings customers. */
export const campaign = () => new URLSearchParams(window.location.search).get("c") ?? undefined;

/** Records a lead (a tap on a contact button) without slowing the visitor down. */
export function tapLead(brandId: number, kind: LeadTap) {
  const body = JSON.stringify({ brandId, kind, campaign: campaign() });
  if (navigator.sendBeacon?.("/api/leads", new Blob([body], { type: "application/json" }))) return;
  fetch("/api/leads", { method: "POST", body, keepalive: true }).catch(() => {});
}

/** A link that counts as a lead when tapped. */
export function LeadLink({ brandId, kind, ...a }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { brandId: number; kind: LeadTap }) {
  return <a {...a} onClick={() => tapLead(brandId, kind)} />;
}
