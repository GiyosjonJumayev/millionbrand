import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { logoUrl } from "@/lib/brands";
import { managedBrands } from "@/lib/team";
import { uzsPerUsd } from "@/lib/config";
import { AdvertiseFlow } from "@/components/AdvertiseFlow";
import { langOf } from "@/i18n/server";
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
  return <AdvertiseFlow initialPkg={pkg} brands={brands} uzsRate={uzsPerUsd()} />;
}
