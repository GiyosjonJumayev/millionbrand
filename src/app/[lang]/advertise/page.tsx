import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { logoUrl } from "@/lib/brands";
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
  const brands = (db().prepare("SELECT id, name, status, logo_version FROM brands WHERE user_id = ? ORDER BY id DESC").all(user.id) as { id: number; name: string; status: string; logo_version: number }[])
    .map((b) => ({ id: b.id, name: b.name, status: b.status, logo: logoUrl(b) }));
  return <AdvertiseFlow initialPkg={pkg} brands={brands} />;
}
