import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/price";
import { digestOn, weekFor, type BrandWeek } from "@/lib/digest";
import { hasRealEmail } from "@/lib/telegram";
import { DigestToggle } from "@/components/DigestToggle";
import { langOf } from "@/i18n/server";
import { fill, href, num } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/digest">) {
  const { t } = await langOf(props.params);
  return { title: t.digest.title, robots: { index: false } };
}

export default async function DigestPage(props: PageProps<"/[lang]/dashboard/digest">) {
  const { lang, t } = await langOf(props.params);
  const g = t.digest;
  const sp = await props.searchParams;
  const user = await currentUser();
  // The link in a summary works without signing in: it only says what happened.
  if (sp.off !== undefined && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-3xl font-extrabold">{sp.off === "1" ? g.offDone : g.offBad}</h1>
        <p className="mt-3 text-muted">{g.offHint}</p>
        <Link href={href(lang, "/login?next=" + href(lang, "/dashboard/digest"))} className="btn btn-primary mt-6">{t.nav.signIn}</Link>
      </div>
    );
  }
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard/digest")}`));
  const me = db().prepare("SELECT telegram_chat_id, email, digest_sent_at FROM users WHERE id = ?").get(user.id) as { telegram_chat_id: string | null; email: string; digest_sent_at: string | null };
  const channel = me.telegram_chat_id ? g.viaTelegram : hasRealEmail(me.email) ? fill(g.viaEmail, { email: me.email }) : g.viaNone;
  const weeks = weekFor(user.id);
  const n = (v: number) => num(v, lang);
  const trend = ([now, before]: [number, number]) => {
    if (!before) return now ? { text: g.new, up: true } : null;
    const pct = Math.round(((now - before) / before) * 100);
    return pct === 0 ? null : { text: `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`, up: pct > 0 };
  };
  const stat = (label: string, v: [number, number]) => {
    const tr = trend(v);
    return (
      <div className="rounded-xl bg-paper p-3">
        <div className="text-sm text-muted">{label}</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="font-display text-2xl font-bold tabular-nums">{n(v[0])}</span>
          {tr && <span className={`text-sm font-semibold ${tr.up ? "text-emerald-700" : "text-red-700"}`}>{tr.text}</span>}
        </div>
      </div>
    );
  };
  const tipPath: Record<NonNullable<BrandWeek["tip"]>, string> = { photos: "/site", about: "", catalog: "/catalog", verify: "/verify", featured: "/promote", spot: "/promote" };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      {sp.off === "1" && <p role="status" className="mb-6 rounded-xl bg-emerald-50 p-4 text-emerald-900">{g.offDone}</p>}
      <h1 className="font-display text-[clamp(30px,4vw,42px)] font-extrabold leading-[1.05]">{g.title}</h1>
      <p className="mt-2 text-muted">{g.lead}</p>
      <div className="card mt-6 p-5">
        <DigestToggle initial={digestOn(user.id)} channel={channel} />
        {me.digest_sent_at && <p className="mt-3 text-sm text-muted">{fill(g.lastSent, { date: me.digest_sent_at.slice(0, 10) })}</p>}
      </div>
      <h2 className="mt-10 font-display text-2xl font-bold">{g.thisWeek}</h2>
      {weeks.length === 0 && <p className="mt-3 rounded-xl bg-paper p-5 text-muted">{g.noBrands}</p>}
      <div className="mt-4 space-y-6">
        {weeks.map((w) => (
          <section key={w.id} className="card p-5" data-testid="digest-brand">
            <h3 className="font-display text-xl font-bold">{w.name}</h3>
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              {stat(g.views, w.views)}{stat(g.clicks, w.clicks)}{stat(g.visits, w.visits)}{stat(g.contacts, w.contacts)}
            </div>
            <ul className="mt-4 space-y-1 text-[15px]">
              {(w.leads > 0 || w.waiting > 0) && <li>{fill(g.leads, { n: n(w.leads), waiting: n(w.waiting) })} {w.waiting > 0 && <Link className="font-semibold text-brand-600 hover:underline" href={href(lang, "/dashboard/inbox")}>{g.answer}</Link>}</li>}
              {w.coupons > 0 && <li>{fill(w.couponSum ? t.coupons.digestSum : t.coupons.digest, { n: n(w.coupons), sum: formatPrice(w.couponSum, w.currency, lang) })}</li>}
              {w.followersNew > 0 && <li>{fill(t.follow.digest, { n: n(w.followersNew), total: n(w.followers) })}</li>}
              {w.reviews > 0 && <li>{fill(g.reviews, { n: n(w.reviews) })}</li>}
              {(w.adViews > 0 || w.adClicks > 0) && <li>{fill(g.ads, { views: n(w.adViews), clicks: n(w.adClicks) })}</li>}
            </ul>
            {w.tip && (
              <p className="mt-4 rounded-xl bg-brand-50 p-3 text-[15px]" data-testid="digest-tip">
                {g.tips[w.tip]} <Link className="font-semibold text-brand-600 hover:underline" href={href(lang, `/dashboard/brand/${w.id}${tipPath[w.tip]}`)}>{g.tipGo}</Link>
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
