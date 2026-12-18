import { BrandTabs } from "@/components/BrandTabs";
import { VerifyForm } from "@/components/VerifyForm";
import { Verified } from "@/components/Verified";
import { latestVerification } from "@/lib/verification";
import { langOf } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/verify">) {
  const { t } = await langOf(props.params);
  return { title: t.trust.verifyTab, robots: { index: false } };
}

export default async function Verify(props: PageProps<"/[lang]/dashboard/brand/[id]/verify">) {
  const { lang, t, brand } = await brandPage(props.params, "/verify");
  const tr = t.trust;
  const v = latestVerification(brand.id);
  return (
    <>
      <BrandTabs lang={lang} t={t} id={brand.id} active="verify" />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(tr.verifyTitle, { name: brand.name })}</h1>
        <p className="mt-2 text-muted">{tr.verifyLead}</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-3">
          {tr.verifyWhy.map((w) => <li key={w} className="card p-4 text-[15px]">{w}</li>)}
        </ul>
        <div className="mt-8">
          {brand.verified ? (
            <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-5 text-emerald-900"><Verified label={tr.verifiedDone} /> {tr.verifiedDone}</p>
          ) : v?.status === "pending" ? (
            <p role="status" className="rounded-xl bg-amber-50 p-5 text-amber-900">{fill(tr.pending, { date: v.created_at.slice(0, 10) })}</p>
          ) : (
            <>
              {v?.status === "rejected" && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-5 text-red-900">{fill(tr.rejected, { notes: v.notes })}</p>}
              <VerifyForm brandId={brand.id} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
