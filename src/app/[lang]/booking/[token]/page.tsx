import Link from "next/link";
import { CancelBooking } from "@/components/CancelBooking";
import { length } from "@/lib/bookingRules";
import { bookingByToken, canBook, googleCalendarLink, telegramLink, whenText } from "@/lib/booking";
import { brandById, logoUrl } from "@/lib/brands";
import { tr } from "@/lib/translate";
import { langOf } from "@/i18n/server";
import { fill, href, parseTime } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/booking/[token]">) {
  const { t } = await langOf(props.params);
  return { title: t.booking.yours, robots: { index: false }, referrer: "no-referrer" as const };
}

// The customer's private page for one booking: what and when, reminders, and a way to cancel. No account needed.
export default async function BookingPage(props: PageProps<"/[lang]/booking/[token]">) {
  const { lang, t } = await langOf(props.params);
  const g = t.booking;
  const x = bookingByToken((await props.params).token);
  const b = x && brandById(x.brand_id);
  if (!x || !b) return (
    <div className="mx-auto w-full max-w-lg px-4 py-14">
      <h1 className="font-display text-3xl font-extrabold leading-[1.05]">{g.notFound}</h1>
      <p className="mt-3 text-muted">{g.notFoundText}</p>
    </div>
  );
  const over = parseTime(x.starts_at) <= Date.now();
  const open = !over && (x.status === "pending" || x.status === "confirmed");
  const [title, text] = g.states[over && (x.status === "pending" || x.status === "confirmed") ? "past" : x.status].map((s) => fill(s, { brand: b.name }));
  const where = [b.address, b.city].filter(Boolean).join(", ");
  const live = b.status === "live";
  const telegram = telegramLink(x);
  const good = open || x.status === "done";
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-10 sm:py-14" data-testid="my-booking" data-status={x.status}>
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl ${good ? "bg-emerald-100 text-emerald-800" : "bg-paper text-muted"}`}>{x.status === "pending" && open ? "…" : good ? "✓" : "–"}</span>
        <div className="min-w-0"><h1 className="font-display text-3xl font-extrabold leading-[1.1] sm:text-4xl">{title}</h1><p className="mt-2 text-[17px] text-muted">{text}</p></div>
      </div>

      <section className="card mt-6 p-5">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl(b)} alt="" className="h-12 w-12 rounded-xl border border-line object-contain" />
          <p className="min-w-0 break-words font-display text-xl font-bold">{b.name}</p>
        </div>
        <p className="mt-4 text-xl font-semibold" data-testid="my-when">{whenText(x, lang)}</p>
        <p className="text-muted">{tr(b.auto_translate, b.main_lang, x.service, lang).text} · {length(x.minutes, t)}{x.guests ? ` · ${g.guests}: ${x.guests}` : ""}</p>
        {where && <p className="mt-3">{where}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {where && <a className="btn btn-ghost" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([where, b.country].filter(Boolean).join(", "))}`}>{g.directions}</a>}
          {b.phone && <a className="btn btn-ghost" href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}>{fill(g.callBrand, { phone: b.phone })}</a>}
        </div>
      </section>

      {open && (
        <section className="mt-8" aria-labelledby="remind-title">
          <h2 id="remind-title" className="font-display text-xl font-bold">{g.remindTitle}</h2>
          {x.status === "pending" && <p className="mt-1 text-muted">{fill(g.remindPending, { brand: b.name })}</p>}
          {(telegram || x.telegram_chat_id || x.email) && <p className="mt-1 text-muted">{g.remindText}</p>}
          {x.telegram_chat_id && <p className="mt-2 font-semibold text-emerald-700">✓ {g.remindTelegramOn}</p>}
          {x.email && <p className="mt-2 break-words font-semibold text-emerald-700">✓ {fill(g.remindEmail, { email: x.email })}</p>}
          <div className="mt-3 grid gap-2">
            {telegram && !x.telegram_chat_id && <a href={telegram} target="_blank" rel="noopener noreferrer" className="btn btn-primary" data-testid="remind-telegram">{g.remindTelegram}</a>}
            <a href={`/api/bookings/${x.token}/calendar`} className="btn btn-ghost" data-testid="add-calendar">{g.addPhone}</a>
            <a href={googleCalendarLink(x, b, lang)} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">{g.addGoogle}</a>
          </div>
        </section>
      )}

      <div className="mt-8 border-t border-line pt-6">
        {open ? <><CancelBooking token={x.token} /><p className="mt-3 text-sm text-muted">{g.keepLink}</p></> : live && (
          <div className="flex flex-wrap gap-2">
            {x.status === "done" && <Link className="btn btn-primary" href={href(lang, `/b/${b.slug}#reviews`)}>{g.review}</Link>}
            {canBook(b) && <Link className={x.status === "done" ? "btn btn-ghost" : "btn btn-primary"} href={href(lang, `/b/${b.slug}#book`)}>{g.again}</Link>}
          </div>
        )}
        {live && <p className="mt-5"><Link href={href(lang, `/b/${b.slug}`)} className="font-semibold text-brand-600 hover:underline">{fill(g.toPage, { brand: b.name })}</Link></p>}
      </div>
    </div>
  );
}
