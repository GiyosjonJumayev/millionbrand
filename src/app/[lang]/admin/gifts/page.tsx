import Link from "next/link";
import { AdminNav } from "@/components/AdminNav";
import { GiftActions, GiveSpot } from "@/components/GiveSpot";
import { logoUrl } from "@/lib/brands";
import { units } from "@/lib/config";
import { giftableBrands, giftList } from "@/lib/gifts";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/gifts">) {
  const { t } = await langOf(props.params);
  return { title: t.gifts.title, robots: { index: false } };
}

export default async function Gifts(props: PageProps<"/[lang]/admin/gifts">) {
  const { lang, t, user } = await adminPage(props.params);
  const g = t.gifts;
  const gifts = giftList();
  const brands = giftableBrands().map((b) => ({ id: b.id, name: b.name, slug: b.slug, owner: b.owner, logo: logoUrl(b) }));
  const day = (s: string) => new Date(s.replace(" ", "T") + "Z").toLocaleDateString(INTL[lang], { timeZone: "Asia/Tashkent" });

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="gifts" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{g.title}</h1>
      <p className="mt-2 max-w-3xl text-muted">{g.lead}</p>

      <section className="mt-8" aria-labelledby="given-title">
        <h2 id="given-title" className="font-display text-2xl font-bold">{g.given}</h2>
        {gifts.length === 0 ? <p className="mt-2 text-muted">{g.none}</p> : (
          <>
            <p className="mt-1 text-muted">{fill(g.total, { n: num(gifts.length, lang), units: num(gifts.reduce((s, p) => s + units(p.w, p.h), 0), lang) })}</p>
            <ul className="mt-4 divide-y divide-line rounded-2xl border border-line" data-testid="gifts">
              {gifts.map((p) => (
                <li key={p.id} className="flex flex-wrap items-start gap-x-6 gap-y-3 p-4" data-gift={p.id}>
                  <div className="min-w-[14rem] flex-1">
                    <Link href={href(lang, `/b/${p.slug}`)} className="font-semibold hover:underline">{p.name}</Link>
                    <p className="text-sm text-muted">{fill(t.checkout.placementVal, { w: p.w, h: p.h, x: p.x, y: p.y })} · {day(p.published_at)}</p>
                    {p.free_note && <p className="mt-1 text-[15px]">{p.free_note}</p>}
                    <p className="mt-1 break-words text-sm text-muted">{p.user_id === user.id ? g.withYou : fill(g.withOwner, { email: p.owner })}</p>
                  </div>
                  <GiftActions id={p.id} name={p.name} canHandOver={p.user_id === user.id} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <GiveSpot brands={brands} />
    </div>
  );
}
