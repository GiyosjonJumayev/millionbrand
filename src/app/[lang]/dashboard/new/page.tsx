import { redirect } from "next/navigation";
import { NewBrand } from "@/components/NewBrand";
import { currentUser } from "@/lib/auth";
import { aiOn } from "@/lib/translate";
import { href } from "@/i18n/config";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/new">) {
  const { lang } = await langOf(props.params);
  return { title: getConsole(lang).newTitle, robots: { index: false } };
}

export default async function NewBrandPage(props: PageProps<"/[lang]/dashboard/new">) {
  const { lang } = await langOf(props.params), c = getConsole(lang);
  if (!(await currentUser())) redirect(href(lang, `/login?next=${href(lang, "/dashboard/new")}`));
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="font-display text-[clamp(28px,3.4vw,40px)] font-extrabold leading-[1.05]">{c.newTitle}</h1>
      <p className="mt-2 text-muted">{c.newLead}</p>
      <NewBrand words={{ save: c.newSave, saving: c.saving }} ai={aiOn()} />
    </div>
  );
}
