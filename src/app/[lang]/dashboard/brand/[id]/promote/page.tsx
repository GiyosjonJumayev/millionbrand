import Link from "next/link";
import { BrandTabs } from "@/components/BrandTabs";
import { CopyField } from "@/components/CopyField";
import { langOf } from "@/i18n/server";
import { fill, href, LOCALES, LOCALE_NAMES, isLocale } from "@/i18n/config";
import { brandPage } from "../guard";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/promote">) {
  const { t } = await langOf(props.params);
  return { title: t.owner.promote, robots: { index: false } };
}

export default async function Promote(props: PageProps<"/[lang]/dashboard/brand/[id]/promote">) {
  const { lang, t, brand } = await brandPage(props.params, "/promote");
  const o = t.owner;
  const sp = await props.searchParams;
  const qrLang = isLocale(sp.qr) ? sp.qr : lang;
  const site = process.env.SITE_URL ?? "http://localhost:3000";
  const page = `${site}/${qrLang}/b/${brand.slug}`;
  const badge = `<a href="${site}/${lang}/b/${brand.slug}" target="_blank" rel="noopener"><img src="${site}/api/badge/${brand.slug}?lang=${lang}" width="240" height="56" alt="${esc(`${o.badgeLine}: ${brand.name}`)}"></a>`;

  return (
    <>
      <BrandTabs lang={lang} t={t} id={brand.id} active="promote" />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(o.promoteTitle, { name: brand.name })}</h1>
        {brand.status !== "live" ? (
          <p className="mt-6 rounded-xl bg-paper p-5">{t.dashboard.private}</p>
        ) : (
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="font-display text-xl font-bold">{o.qrTitle}</h2>
              <p className="mt-1 text-[15px] text-muted">{o.qrText}</p>
              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t.nav.language}>
                {LOCALES.map((l) => (
                  <Link key={l} href={href(lang, `/dashboard/brand/${brand.id}/promote?qr=${l}`)} aria-current={l === qrLang ? "true" : undefined}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium ${l === qrLang ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`}>{LOCALE_NAMES[l]}</Link>
                ))}
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/qr/${brand.slug}?lang=${qrLang}`} alt={o.qrTitle} width={220} height={220} className="mt-4 h-[220px] w-[220px] rounded-xl border border-line" />
              <a href={`/api/qr/${brand.slug}?lang=${qrLang}&download`} download className="btn btn-primary mt-4">{o.qrDownload}</a>
            </section>
            <div className="space-y-6">
              <section className="card p-5">
                <h2 className="font-display text-xl font-bold">{o.linkTitle}</h2>
                <p className="mt-1 mb-3 text-[15px] text-muted">{o.linkText}</p>
                <CopyField id="page-link" value={page} label={o.linkTitle} />
              </section>
              <section className="card p-5">
                <h2 className="font-display text-xl font-bold">{o.badgeTitle}</h2>
                <p className="mt-1 text-[15px] text-muted">{o.badgeText}</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/badge/${brand.slug}?lang=${lang}`} alt="" width={240} height={56} className="my-4" />
                <CopyField id="badge-code" value={badge} label={o.badgeTitle} multiline />
              </section>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
