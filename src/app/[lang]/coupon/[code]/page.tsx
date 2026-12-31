import Link from "next/link";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { WatchCoupon } from "@/components/CouponButtons";
import { currentUser } from "@/lib/auth";
import { brandById, logoUrl } from "@/lib/brands";
import { brandByTill, couponByCode, deviceId, shopToday, tillKey, tillOnDevice } from "@/lib/coupons";
import { showCode, showDate } from "@/lib/couponRules";
import { siteUrl } from "@/lib/mail";
import { canManage } from "@/lib/team";
import { langOf } from "@/i18n/server";
import { fill, href } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/coupon/[code]">) {
  const { t } = await langOf(props.params);
  return { title: t.coupons.title, robots: { index: false }, referrer: "no-referrer" as const };
}

// The customer's coupon: a QR code for the shop to scan. On the shop's own phone the same link opens the till instead.
export default async function CouponPage(props: PageProps<"/[lang]/coupon/[code]">) {
  const { lang, t } = await langOf(props.params);
  const g = t.coupons;
  const c = couponByCode((await props.params).code);
  const b = c && brandById(c.brand_id);
  if (!c || !b || b.status === "hidden") return (
    <div className="mx-auto w-full max-w-lg px-4 py-14">
      <h1 className="font-display text-3xl font-extrabold leading-[1.05]">{g.notFound}</h1>
      <p className="mt-3 text-muted">{g.notFoundText}</p>
    </div>
  );
  const mine = (await deviceId()) === c.device;
  if (!mine) {
    const key = await tillOnDevice();
    if (key && brandByTill(key)?.id === b.id) redirect(href(lang, `/till/${key}?code=${c.code}`));
  }
  const manager = canManage(await currentUser(), b);
  const state = c.used_at ? "used" : c.valid_until < shopToday(b) ? "expired" : "ok";
  const until = showDate(c.valid_until);
  const where = [b.address, b.city].filter(Boolean).join(", ");
  // Without a language in the link, the shop's phone opens it in its own.
  const qr = state === "ok" ? await QRCode.toString(`${siteUrl()}/coupon/${c.code}`, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#0b1220", light: "#ffffff" } }) : "";
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-8 sm:py-12" data-testid="coupon" data-state={state}>
      {manager && !mine && state === "ok" && (
        <div className="mb-6 rounded-2xl bg-sun/30 p-4">
          <p className="font-semibold">{fill(g.staff, { brand: b.name })}</p>
          <a href={href(lang, `/till/${tillKey(b.id)}?code=${c.code}`)} className="btn btn-primary mt-3" data-testid="staff-open">{g.staffOpen}</a>
        </div>
      )}
      {state !== "ok" && (
        <div className="mb-6 flex items-start gap-4">
          <span aria-hidden="true" className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl ${state === "used" ? "bg-emerald-100 text-emerald-800" : "bg-paper text-muted"}`}>{state === "used" ? "✓" : "–"}</span>
          <div className="min-w-0"><h1 className="font-display text-3xl font-extrabold leading-[1.1]">{g[state][0]}</h1><p className="mt-2 text-[17px] text-muted">{fill(g[state][1], { date: until })}</p></div>
        </div>
      )}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-dashed border-line p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl(b)} alt="" className="h-12 w-12 rounded-xl border border-line object-contain" />
          <p className="min-w-0 break-words font-semibold">{fill(g.from, { brand: b.name })}</p>
        </div>
        <div className="p-5 text-center">
          {state === "ok" ? <h1 className="break-words font-display text-2xl font-extrabold leading-tight sm:text-3xl">{c.title}</h1> : <p className="break-words font-display text-2xl font-extrabold leading-tight">{c.title}</p>}
          {c.details && <p className="mt-2 whitespace-pre-line break-words text-ink/80">{c.details}</p>}
          {state === "ok" && (
            <>
              <div className="mx-auto mt-5 w-full max-w-64 rounded-2xl border border-line bg-white p-2 [&>svg]:h-auto [&>svg]:w-full" role="img" aria-label="QR" data-testid="coupon-qr" dangerouslySetInnerHTML={{ __html: qr }} />
              <p className="mt-4 text-[17px]">{g.how}</p>
              <p className="mt-3 text-muted">{g.code}</p>
              <p className="font-mono text-3xl font-bold tracking-wider" data-testid="coupon-code">{showCode(c.code)}</p>
              <p className="mt-3 font-semibold">{fill(g.until, { date: until })}</p>
            </>
          )}
        </div>
      </section>
      {state === "ok" && <><WatchCoupon code={c.code} />{mine && <p className="mt-4 text-[15px] text-muted">{g.keep}</p>}</>}
      {where && state === "ok" && (
        <p className="mt-5">{where} · <a className="font-semibold text-brand-600 hover:underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([where, b.country].filter(Boolean).join(", "))}`}>{g.directions}</a></p>
      )}
      {b.status === "live" && (
        <div className="mt-5 flex flex-wrap gap-2">
          {state === "used" && <Link className="btn btn-primary" href={href(lang, `/b/${b.slug}#reviews`)}>{g.review}</Link>}
          <Link className="btn btn-ghost" href={href(lang, `/b/${b.slug}`)}>{fill(g.toPage, { brand: b.name })}</Link>
        </div>
      )}
    </div>
  );
}
