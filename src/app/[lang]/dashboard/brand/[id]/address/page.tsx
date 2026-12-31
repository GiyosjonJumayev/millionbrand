import { AddressSetup } from "@/components/AddressSetup";
import { BrandTabs } from "@/components/BrandTabs";
import { ADDRESS_YEAR_CENTS, money } from "@/lib/config";
import { addressOf, addressOffered, addressPaid, KEEP_DAYS, recordName, rootOf, showHost, type Seen } from "@/lib/domains";
import { db } from "@/lib/db";
import { langOf } from "@/i18n/server";
import { ago, INTL } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/address">) {
  const { t } = await langOf(props.params);
  return { title: t.address.title, robots: { index: false } };
}

export default async function AddressPage(props: PageProps<"/[lang]/dashboard/brand/[id]/address">) {
  const { lang, t, brand: b, helper } = await brandPage(props.params, "/address");
  const g = t.address, a = addressOf(b.id);
  const until = (db().prepare("SELECT address_until u FROM brands WHERE id = ?").get(b.id) as { u: string | null }).u;
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="address" />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{g.title}</h1>
        <p className="mt-2 max-w-2xl text-muted">{g.lead}</p>
        <AddressSetup key={`${a?.id}-${a?.status}`} brandId={b.id} price={money(ADDRESS_YEAR_CENTS, INTL[lang])} live={b.status === "live"} offered={addressOffered(b.id)} helper={helper}
          paid={addressPaid({ address_until: until })} until={until?.slice(0, 10) ?? ""} keepDays={KEEP_DAYS}
          address={a ? {
            host: a.host, shown: showHost(a.host), status: a.status as "waiting" | "records" | "live" | "declined", note: a.note, down: !!a.down_since,
            root: a.host === `www.${rootOf(a.host)}` ? showHost(rootOf(a.host)) : "", checked: a.checked_at ? ago(a.checked_at, lang) : "",
            records: a.cname ? [
              { type: "CNAME", name: recordName(a.host, a.host), value: a.cname, state: (JSON.parse(a.seen) as Seen).cname ?? null },
              ...(a.txt_name ? [{ type: "TXT", name: recordName(a.txt_name, a.host), value: a.txt_value, state: (JSON.parse(a.seen) as Seen).txt ?? null }] : []),
            ] : [],
          } : null} />
      </div>
    </>
  );
}
