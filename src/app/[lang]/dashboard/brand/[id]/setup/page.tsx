import Link from "next/link";
import { BrandTabs } from "@/components/BrandTabs";
import { SetupAsk, SetupReply } from "@/components/SetupOwner";
import { SetupFiles, SetupTalk } from "@/components/SetupTalk";
import { releaseExpired } from "@/lib/inventory";
import { money } from "@/lib/config";
import { filesOf, lastSetup, messagesOf, openSetup, SETUP_CLOSE_DAYS, setupRules } from "@/lib/setups";
import { langOf } from "@/i18n/server";
import { fill, href, INTL } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/setup">) {
  const { t } = await langOf(props.params);
  return { title: t.setup.tab, robots: { index: false } };
}

const STEP = { asked: 0, unpaid: 0, todo: 0, working: 1, ready: 2 } as const;

export default async function SetupPage(props: PageProps<"/[lang]/dashboard/brand/[id]/setup">) {
  const { lang, t, brand, helper } = await brandPage(props.params, "/setup");
  const g = t.setup;
  releaseExpired();
  const r = setupRules();
  const price = r.cents ? money(r.cents, INTL[lang]) : null;
  const s = openSetup(brand.id), last = lastSetup(brand.id);
  const at = s && STEP[s.status as keyof typeof STEP];
  return (
    <>
      <BrandTabs lang={lang} t={t} id={brand.id} active="setup" />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{s ? fill(g.openTitle, { brand: brand.name }) : g.offerTitle}</h1>
        {helper ? (
          <div className="mt-4 rounded-2xl bg-paper p-5">
            <p>{g.helperNote}</p>
            <Link href={href(lang, `/admin/setups${s ? `#s${s.id}` : ""}`)} className="btn btn-primary mt-4">{g.adminTab}</Link>
          </div>
        ) : s && at !== undefined ? (
          <div data-testid="setup-open" data-status={s.status}>
            <ol className="mt-6 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
              {g.steps.map((x, i) => (
                <li key={x} aria-current={i === at ? "step" : undefined} className={`border-t-4 pt-2 text-[15px] ${i <= at ? "border-brand-600 font-semibold" : "border-line text-muted"}`}>{x}</li>
              ))}
            </ol>
            <p role="status" className={`mt-6 rounded-2xl p-5 text-[17px] ${s.status === "ready" ? "bg-emerald-50 text-emerald-950" : "bg-brand-50"}`}>{fill(g.now[s.status as keyof typeof g.now], { days: r.days, price: price ?? "", close: SETUP_CLOSE_DAYS })}</p>
            {s.status === "ready" && <Link href={href(lang, `/b/${brand.slug}`)} target="_blank" className="btn btn-ghost mt-4">{t.page.view} ↗</Link>}
            <section className="mt-8 space-y-4" aria-label={g.request}>
              {s.note && <div><h2 className="font-semibold">{g.request}</h2><p className="mt-1 whitespace-pre-line break-words text-muted">{s.note}</p></div>}
              <SetupFiles files={filesOf(s.id)} t={t} />
              <SetupTalk messages={messagesOf(s.id)} mine="owner" owner={g.you} lang={lang} t={t} />
            </section>
            <div className="mt-6"><SetupReply key={s.status} id={s.id} status={s.status as keyof typeof STEP} price={price} paid={s.price_cents > 0} /></div>
          </div>
        ) : (
          <>
            {last?.status === "done" && <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-950" data-testid="setup-done">{g.doneNote}</p>}
            <p className="mt-3 text-lg text-muted">{g.lead}</p>
            <ul className="mt-5 space-y-2 text-[17px]">{g.points.map((x) => <li key={x} className="flex gap-3"><span aria-hidden="true" className="text-brand-600">✓</span>{x}</li>)}</ul>
            <p className="mt-6 flex flex-wrap items-baseline gap-x-3"><span className="font-display text-4xl font-extrabold">{price ?? g.freePrice}</span><span className="text-muted">{fill(price ? g.once : g.onceFree, { days: r.days })}</span></p>
            <SetupAsk brandId={brand.id} price={price} free={r.free} phone={brand.phone} />
          </>
        )}
      </div>
    </>
  );
}
