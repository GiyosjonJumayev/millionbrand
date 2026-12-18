import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { brandById, itemsFor, logoUrl } from "@/lib/brands";
import { EditBrand } from "@/components/EditBrand";
import { langOf } from "@/i18n/server";
import { href, isLocale } from "@/i18n/config";

const tr = (s: string) => { try { return JSON.parse(s || "{}"); } catch { return {}; } };

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]">) {
  const { t } = await langOf(props.params);
  return { title: t.dashboard.edit, robots: { index: false } };
}

export default async function EditPage(props: PageProps<"/[lang]/dashboard/brand/[id]">) {
  const { lang } = await langOf(props.params);
  const user = await currentUser();
  const id = Number((await props.params).id);
  if (!user) redirect(href(lang, `/login?next=${href(lang, `/dashboard/brand/${id}`)}`));
  const b = brandById(id);
  if (!b || (b.user_id !== user.id && user.role !== "admin")) notFound();
  const s = JSON.parse(b.socials || "{}");
  const initial = {
    name: b.name, tagline: b.tagline, description: b.description, category: b.category, country: b.country, city: b.city,
    website: b.website, email: b.email, phone: b.phone, address: b.address,
    socials: { instagram: s.instagram ?? "", telegram: s.telegram ?? "", facebook: s.facebook ?? "", linkedin: s.linkedin ?? "" },
    items: itemsFor(b.id).map((i) => ({ kind: i.kind, name: i.name, description: i.description, price_text: i.price_text, i18n: tr(i.i18n) })),
    main_lang: isLocale(b.main_lang) ? b.main_lang : lang,
    i18n: tr(b.i18n),
    rights_confirmed: true,
  };
  return <EditBrand id={b.id} slug={b.slug} initial={initial} logo={logoUrl(b)} />;
}
