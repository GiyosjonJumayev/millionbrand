import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { brandById, itemsFor, logoUrl } from "@/lib/brands";
import { EditBrand } from "@/components/EditBrand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit brand" };

export default async function EditPage(props: PageProps<"/dashboard/brand/[id]">) {
  const user = await currentUser();
  const id = Number((await props.params).id);
  if (!user) redirect(`/login?next=/dashboard/brand/${id}`);
  const b = brandById(id);
  if (!b || (b.user_id !== user.id && user.role !== "admin")) notFound();
  const s = JSON.parse(b.socials || "{}");
  const initial = {
    name: b.name, tagline: b.tagline, description: b.description, category: b.category, country: b.country, city: b.city,
    website: b.website, email: b.email, phone: b.phone, address: b.address,
    socials: { instagram: s.instagram ?? "", telegram: s.telegram ?? "", facebook: s.facebook ?? "", linkedin: s.linkedin ?? "" },
    items: itemsFor(b.id).map((i) => ({ kind: i.kind, name: i.name, description: i.description, price_text: i.price_text })),
    rights_confirmed: true,
  };
  return <EditBrand id={b.id} slug={b.slug} initial={initial} logo={logoUrl(b)} />;
}
