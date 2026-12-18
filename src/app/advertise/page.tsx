import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { logoUrl } from "@/lib/brands";
import { AdvertiseFlow } from "@/components/AdvertiseFlow";

export const dynamic = "force-dynamic";
export const metadata = { title: "Get your spot" };

export default async function Advertise(props: PageProps<"/advertise">) {
  const sp = await props.searchParams;
  const pkg = typeof sp.pkg === "string" ? sp.pkg : "business";
  const user = await currentUser();
  if (!user) redirect(`/register?next=${encodeURIComponent(`/advertise?pkg=${pkg}`)}`);
  const brands = (db().prepare("SELECT id, name, status, logo_version FROM brands WHERE user_id = ? ORDER BY id DESC").all(user.id) as { id: number; name: string; status: string; logo_version: number }[])
    .map((b) => ({ id: b.id, name: b.name, status: b.status, logo: logoUrl(b) }));
  return <AdvertiseFlow initialPkg={pkg} brands={brands} />;
}
