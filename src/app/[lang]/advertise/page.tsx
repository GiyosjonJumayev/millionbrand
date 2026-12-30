import { currentUser } from "@/lib/auth";
import { logoUrl } from "@/lib/brands";
import { managedBrands } from "@/lib/team";
import { priceStep, uzsPerUsd } from "@/lib/config";
import { inventoryStats } from "@/lib/inventory";
import { db } from "@/lib/db";
import { bankSettings } from "@/lib/bank";
import { AdvertiseFlow, type Start } from "@/components/AdvertiseFlow";
import { langOf } from "@/i18n/server";
import { aiOn } from "@/lib/translate";
import { telegramEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/advertise">) {
  const { t } = await langOf(props.params);
  return { title: t.advertise.title };
}

export default async function Advertise(props: PageProps<"/[lang]/advertise">) {
  await langOf(props.params);
  const sp = await props.searchParams;
  const pkg = typeof sp.pkg === "string" ? sp.pkg : "business";
  const user = await currentUser();
  // Visitors plan their spot and brand first; the account is made in the last step, without leaving the page.
  const brands = (user ? managedBrands(user.id) : [])
    .map((b) => ({ id: b.id, name: b.name, status: b.status, logo: logoUrl(b), hasLogo: !!b.logo_file }));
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
  const bank = bankSettings();
  return <AdvertiseFlow initialPkg={pkg} brands={brands} uzsRate={uzsPerUsd()} price={priceStep(inventoryStats().sold)} start={start} ai={aiOn()} guest={!user} telegram={telegramEnabled()} transferFrom={bank.on ? bank.min : 0} />;
}
