import Link from "next/link";
import { AcceptHandover } from "@/components/GiveSpot";
import { currentUser } from "@/lib/auth";
import { logoUrl } from "@/lib/brands";
import { handoverBrand } from "@/lib/gifts";
import { langOf } from "@/i18n/server";
import { fill, href } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/handover/[token]">) {
  const { t } = await langOf(props.params);
  return { title: t.gifts.ownerTitle, robots: { index: false }, referrer: "no-referrer" as const };
}

// Where a business owner lands from the private link an admin sent: sign in, then take over the page.
export default async function Handover(props: PageProps<"/[lang]/handover/[token]">) {
  const { lang, t } = await langOf(props.params);
  const g = t.gifts;
  const { token } = await props.params;
  const brand = handoverBrand(token);
  const user = await currentUser();
  const next = `?next=${encodeURIComponent(href(lang, `/handover/${token}`))}`;

  return (
    <div className="mx-auto w-full max-w-md px-4 py-14">
      {!brand ? (
        <>
          <h1 className="font-display text-3xl font-extrabold leading-[1.05]">{g.badLink}</h1>
          <p className="mt-3 text-muted">{g.badLinkText}</p>
        </>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl(brand)} alt="" className="h-20 w-20 rounded-xl border border-line object-contain" />
          <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.05]">{fill(g.ownerHead, { name: brand.name })}</h1>
          <p className="mt-3 text-muted">{g.ownerText}</p>
          <p className="mt-3"><Link href={href(lang, `/b/${brand.slug}`)} className="font-semibold text-brand-600 hover:underline">{g.seePage}</Link></p>
          <div className="mt-8">
            {!user ? (
              <div className="grid gap-3">
                <Link href={href(lang, `/register${next}`)} className="btn btn-primary">{t.auth.createBtn}</Link>
                <Link href={href(lang, `/login${next}`)} className="btn btn-ghost">{t.auth.signIn}</Link>
              </div>
            ) : user.id === brand.user_id ? (
              <p className="rounded-xl bg-paper p-4">{g.ownLink}</p>
            ) : <AcceptHandover token={token} />}
          </div>
        </>
      )}
    </div>
  );
}
