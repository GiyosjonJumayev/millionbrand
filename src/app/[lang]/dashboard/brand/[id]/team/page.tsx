import { BrandTabs } from "@/components/BrandTabs";
import { TeamManager } from "@/components/TeamManager";
import { team } from "@/lib/team";
import { langOf } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/team">) {
  const { t } = await langOf(props.params);
  return { title: t.owner.team, robots: { index: false } };
}

export default async function Team(props: PageProps<"/[lang]/dashboard/brand/[id]/team">) {
  const { lang, t, brand, isOwner } = await brandPage(props.params, "/team");
  const tm = team(brand.id);
  return (
    <>
      <BrandTabs lang={lang} t={t} id={brand.id} active="team" />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(t.owner.teamTitle, { name: brand.name })}</h1>
        <p className="mt-2 text-muted">{t.owner.teamLead}</p>
        <TeamManager brandId={brand.id} owner={tm.owner} members={tm.members} invites={tm.invites} canEdit={isOwner} />
      </div>
    </>
  );
}
