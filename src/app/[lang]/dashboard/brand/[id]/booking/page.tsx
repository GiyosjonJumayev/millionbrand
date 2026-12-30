import Link from "next/link";
import { BookingList, type Row } from "@/components/BookingList";
import { BookingSettings } from "@/components/BookingSettings";
import { BrandTabs } from "@/components/BrandTabs";
import { TelegramConnect } from "@/components/TelegramConnect";
import { bookingsOf, servicesOf, settingsOf, type Booking } from "@/lib/booking";
import { localAt } from "@/lib/bookingRules";
import { catalogOf } from "@/lib/catalog";
import { db } from "@/lib/db";
import { isPlus } from "@/lib/pages";
import { formatPrice } from "@/lib/price";
import { telegramEnabled } from "@/lib/telegram";
import { langOf } from "@/i18n/server";
import { href, parseTime } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/booking">) {
  const { t } = await langOf(props.params);
  return { title: t.booking.title, robots: { index: false } };
}

const row = (x: Booking): Row => {
  const { date, min } = localAt(parseTime(x.starts_at), x.tz);
  return {
    id: x.id, date, min, minutes: x.minutes, service: x.service, name: x.name, phone: x.phone, email: x.email, guests: x.guests, note: x.note, status: x.status,
    byOwner: !!x.by_owner, byCustomer: x.cancelled_by === "customer", reminder: x.telegram_chat_id ? "telegram" : x.email ? "email" : "none", started: parseTime(x.starts_at) <= Date.now(),
  };
};

export default async function BookingPage(props: PageProps<"/[lang]/dashboard/brand/[id]/booking">) {
  const { lang, t, user, brand: b, helper } = await brandPage(props.params, "/booking");
  const g = t.booking;
  const s = settingsOf(b);
  const saved = servicesOf(b.id);
  const { next, past } = bookingsOf(b.id, s.tz);
  const fresh = !saved.length && !next.length && !past.length;
  const asked = (await props.searchParams).tab;
  const tab = asked === "settings" || (fresh && asked !== "list") ? "settings" : "list";
  // The first time, the services from the catalog are filled in to start from.
  const services = saved.length ? saved : catalogOf(b.id).filter((i) => i.kind === "service").slice(0, 12)
    .map((i) => ({ id: 0, name: i.name, minutes: 30, places: s.places, price: i.price != null ? formatPrice(i.price, i.currency || "UZS", lang) : i.price_text }));
  const telegram = (db().prepare("SELECT telegram_chat_id FROM users WHERE id = ?").get(user.id) as { telegram_chat_id: string | null }).telegram_chat_id;
  const at = (x: string) => href(lang, `/dashboard/brand/${b.id}/booking?tab=${x}`);
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="booking" />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{g.title}</h1>
        <p className="mt-2 max-w-2xl text-muted">{g.lead}</p>
        <nav className="mt-6 flex gap-6 border-b border-line" aria-label={g.title}>
          {(["list", "settings"] as const).map((x) => (
            <Link key={x} href={at(x)} aria-current={tab === x ? "page" : undefined} className={`-mb-px flex min-h-11 items-center border-b-2 text-[17px] font-semibold ${tab === x ? "border-brand-600 text-ink" : "border-transparent text-muted hover:text-ink"}`}>{g[x]}</Link>
          ))}
        </nav>
        {tab === "settings"
          ? <BookingSettings brandId={b.id} slug={b.slug} settings={s} services={services} paid={isPlus(b)} live={b.status === "live"} />
          : <BookingList brandId={b.id} next={next.map(row)} past={past.map(row)} today={localAt(Date.now(), s.tz).date} services={saved} on={s.on} guests={s.guests} />}
        {tab === "list" && !helper && !telegram && telegramEnabled() && <div className="mt-8"><TelegramConnect enabled connected={false} /></div>}
      </div>
    </>
  );
}
