import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { brandBySlug, isUnclaimed } from "@/lib/brands";
import { maskEmail } from "@/lib/listings";
import { mailReady } from "@/lib/mail";
import { RemoveFlow } from "@/components/ClaimFlow";
import { langOf } from "@/i18n/server";
import { fill, href } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/remove/[slug]">): Promise<Metadata> {
  const { t } = await langOf(props.params);
  return { title: t.listings.removeBtn, robots: { index: false } };
}

export default async function RemovePage(props: PageProps<"/[lang]/remove/[slug]">) {
  const { lang, t } = await langOf(props.params);
  const b = brandBySlug((await props.params).slug);
  if (!b || b.status !== "live") notFound();
  if (!isUnclaimed(b)) redirect(href(lang, `/b/${b.slug}`));
  const l = t.listings;
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <Link href={href(lang, `/b/${b.slug}`)} className="text-[15px] text-muted hover:underline">← {b.name}</Link>
      <h1 className="mt-4 font-display text-[clamp(28px,4vw,44px)] font-extrabold leading-[1.05]">{fill(l.removeTitle, { name: b.name })}</h1>
      <p className="mt-3 text-lg text-muted">{l.removeLead}</p>
      <div className="mt-6"><RemoveFlow id={b.id} email={b.email && mailReady() ? maskEmail(b.email) : null} /></div>
      <Link href={href(lang, `/claim/${b.slug}`)} className="mt-6 inline-block font-semibold text-brand-600 hover:underline">{l.claimInstead}</Link>
    </div>
  );
}
