import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { logoUrl } from "@/lib/brands";
import { managedBrands } from "@/lib/team";
import { priceStep, uzsPerUsd } from "@/lib/config";
import { inventoryStats } from "@/lib/inventory";
import { db } from "@/lib/db";
import { AdvertiseFlow, type Start } from "@/components/AdvertiseFlow";
import { langOf } from "@/i18n/server";
import { aiOn } from "@/lib/translate";
import { href } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/advertise">) {
  const { t } = await langOf(props.params);
  return { title: t.advertise.title };
}

export default async function Advertise(props: PageProps<"/[lang]/advertise">) {
  const { lang } = await langOf(props.params);
  const sp = await props.searchParams;
  const pkg = typeof sp.pkg === "string" ? sp.pkg : "business";
  const user = await currentUser();
  if (!user) redirect(href(lang, `/register?next=${encodeURIComponent(href(lang, `/advertise?pkg=${pkg}`))}`));
  const brands = managedBrands(user.id)
    .map((b) => ({ id: b.id, name: b.name, status: b.status, logo: logoUrl(b) }));
  // ?brand=ID&grow=1 looks for space next to the brand's block; ?zone=centre looks in the centre zone.
  const start: Start = {};
  const bid = Number(sp.brand);
  if (brands.some((b) => b.id === bid)) {
    start.brandId = bid;
    if (sp.grow) {
      const p = db().prepare("SELECT x, y, w, h FROM placements WHERE brand_id = ? AND status IN ('live','in_review') ORDER BY id DESC LIMIT 1").get(bid) as { x: number; y: number; w: number; h: number } | undefined;
      if (p) start.near = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
    }
  }
  if (sp.zone === "centre") start.zone = "centre";
  return <AdvertiseFlow initialPkg={pkg} brands={brands} uzsRate={uzsPerUsd()} price={priceStep(inventoryStats().sold)} start={start} ai={aiOn()} />;
}
