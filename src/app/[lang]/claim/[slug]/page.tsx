import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { brandBySlug, isUnclaimed, logoUrl } from "@/lib/brands";
import { currentUser } from "@/lib/auth";
import { maskEmail, myClaim } from "@/lib/listings";
import { mailReady } from "@/lib/mail";
import { telegramEnabled } from "@/lib/telegram";
import { ClaimFlow } from "@/components/ClaimFlow";
import { langOf } from "@/i18n/server";
import { fill, href, INTL } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/claim/[slug]">): Promise<Metadata> {
  const { t } = await langOf(props.params);
  return { title: t.listings.claimBtn, robots: { index: false } };
}

export default async function ClaimPage(props: PageProps<"/[lang]/claim/[slug]">) {
  const { lang, t } = await langOf(props.params);
  const { slug } = await props.params;
  const b = brandBySlug(slug);
  if (!b || b.status !== "live") notFound();
  const user = await currentUser();
  // Already claimed: the new owner goes to the dashboard, anyone else to the page.
  if (!isUnclaimed(b)) redirect(href(lang, user?.id === b.user_id ? `/dashboard?claimed=${b.id}` : `/b/${b.slug}`));
  const l = t.listings;
  const last = user ? myClaim(b.id, user.id) : undefined;
  const pending = last?.status === "pending";

  return (
    <div className="wrap grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
      <div>
        <Link href={href(lang, `/b/${b.slug}`)} className="text-[15px] text-muted hover:underline">← {b.name}</Link>
        <div className="mt-4 flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl(b)} alt="" width={64} height={64} className="h-16 w-16 shrink-0 rounded-xl border border-line object-contain" />
          <h1 className="font-display text-[clamp(28px,4vw,44px)] font-extrabold leading-[1.05]">{fill(l.claimTitle, { name: b.name })}</h1>
        </div>
        <p className="mt-4 max-w-xl text-lg text-muted">{l.claimLead}</p>
        <ul className="mt-6 max-w-xl space-y-3 text-[17px]">
          {l.benefits.map((x) => (
            <li key={x} className="flex gap-3"><span aria-hidden="true" className="font-bold text-emerald-700">✓</span>{x}</li>
          ))}
        </ul>
        <Link href={href(lang, `/remove/${b.slug}`)} rel="nofollow" className="mt-8 inline-block text-[15px] text-muted underline underline-offset-4">{l.removeBtn}</Link>
      </div>
      <div className="space-y-4">
        {pending ? (
          <p role="status" className="rounded-2xl bg-emerald-50 p-5 text-emerald-900" data-testid="claim-pending">
            {fill(l.pending, { date: new Date(last.created_at.replace(" ", "T") + "Z").toLocaleDateString(INTL[lang], { timeZone: "Asia/Tashkent" }) })}
          </p>
        ) : last?.status === "rejected" ? (
          <p role="status" className="rounded-2xl bg-sun/20 p-5" data-testid="claim-rejected">{last.reason ? fill(l.rejected, { reason: last.reason.replace(/([^.!?])$/, "$1.") }) : l.rejectedPlain}</p>
        ) : null}
        <ClaimFlow id={b.id} slug={b.slug} signedIn={!!user} userName={user?.name ?? ""} email={b.email && mailReady() ? maskEmail(b.email) : null} telegram={telegramEnabled()} pending={pending} />
      </div>
    </div>
  );
}
