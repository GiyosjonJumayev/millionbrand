"use client";

/** Records a lead (a tap on WhatsApp, phone, website or map) without slowing the visitor down. */
export function tapLead(brandId: number, kind: "whatsapp" | "call" | "website" | "map") {
  const body = JSON.stringify({ brandId, kind });
  if (navigator.sendBeacon?.("/api/leads", new Blob([body], { type: "application/json" }))) return;
  fetch("/api/leads", { method: "POST", body, keepalive: true }).catch(() => {});
}

/** A link that counts as a lead when tapped. */
export function LeadLink({ brandId, kind, ...a }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { brandId: number; kind: "whatsapp" | "call" | "website" | "map" }) {
  return <a {...a} onClick={() => tapLead(brandId, kind)} />;
}
