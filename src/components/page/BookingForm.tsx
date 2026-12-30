"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { addDays, dayMonth, length, localAt, weekday, WINDOW, type BookingService, type PublicBooking } from "@/lib/bookingRules";
import { Honeypot } from "../Honeypot";
import { campaign } from "../LeadLink";
import { PayLater } from "../PayLater";

type Times = { today: string; last: string; days: { date: string; times: string[] }[] };

/** Books a time in three steps on one screen: the service, the day and time, then who is coming. */
export function BookingForm({ brandId, booking, verified, preview }: { brandId: number; booking: PublicBooking; verified: boolean; preview?: boolean }) {
  const { t, lang, href } = useI18n();
  const g = t.booking;
  const [service, setService] = useState<BookingService>(booking.services[0]);
  const [from, setFrom] = useState("");
  const [data, setData] = useState<Times | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [zone, setZone] = useState(false);
  const wanted = useRef("");
  // The list changes when the owner edits it beside the preview.
  const chosen = booking.services.find((x) => x.id === service.id) ?? booking.services[0];

  const load = useCallback(async (id: number, start: string) => {
    const key = (wanted.current = `${id}|${start}|${Math.random()}`);
    setData(null);
    const res = await fetch(`/api/bookings?${new URLSearchParams({ brand: String(brandId), service: String(id), ...(start ? { from: start } : {}) })}`).catch(() => null);
    const j = await res?.json().catch(() => null);
    // A slower answer to an earlier choice must not replace a newer one.
    if (wanted.current !== key) return;
    if (!res?.ok || !j) { setErr(j?.error ?? g.failed); setData({ today: "", last: "", days: [] }); return; }
    setData(j);
    const first = (j as Times).days.find((d) => d.times.length);
    setDate((d) => ((j as Times).days.find((x) => x.date === d)?.times.length ? d : first?.date ?? ""));
  }, [brandId, g.failed]);
  useEffect(() => { setTime(""); void load(chosen.id, from); }, [chosen.id, from, load]);
  // Someone in another time zone is told whose clock this is.
  useEffect(() => { const now = Date.now(); setZone(localAt(now, booking.tz).min !== localAt(now, Intl.DateTimeFormat().resolvedOptions().timeZone).min); }, [booking.tz]);

  const day = data?.days.find((d) => d.date === date);
  const none = !!data && !data.days.some((d) => d.times.length);
  const canEarlier = !!data && !!from && from > data.today;
  const canLater = !!data && data.days.length > 0 && data.days[data.days.length - 1].date < data.last;
  const shift = (n: number) => { const base = from || data?.today || ""; const to = addDays(base, n); setFrom(data && to <= data.today ? "" : to); };
  const when = date && time ? `${g.days[weekday(date)]}, ${dayMonth(date)}, ${time}` : "";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preview || !when) return;
    setBusy(true); setErr("");
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const res = await fetch("/api/bookings", { method: "POST", body: JSON.stringify({ ...f, brandId, service: chosen.id, date, time, campaign: campaign() }) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (res?.ok && j?.token) { window.location.assign(href(`/booking/${j.token}`)); return; }
    setBusy(false);
    setErr(j?.error ?? g.failed);
    // Someone else may have been quicker: show what is still free.
    if (res?.status === 409) { setTime(""); void load(chosen.id, from); }
  }

  const chip = (on: boolean) => `rounded-xl border text-center transition disabled:cursor-not-allowed disabled:opacity-40 ${on ? "border-transparent bg-[var(--accent)] text-[var(--on-accent)]" : "surface border-line hover:border-brand-500"}`;

  return (
    <form className="relative mt-5 space-y-6" onSubmit={submit} data-testid="booking-form" lang={lang}>
      {!preview && <Honeypot />}
      <fieldset>
        <legend className="label">{g.service}</legend>
        <div className="grid gap-2 @lg:grid-cols-2">
          {booking.services.map((s) => (
            <label key={s.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 has-focus-visible:outline-3 has-focus-visible:outline-brand-500 ${s.id === chosen.id ? "border-brand-600 bg-brand-50" : "border-line hover:border-brand-200"}`}>
              <input type="radio" name="service-pick" className="h-5 w-5 shrink-0 accent-[var(--accent)]" checked={s.id === chosen.id} onChange={() => { setErr(""); setService(s); }} />
              <span className="min-w-0"><span className="block break-words font-semibold">{s.name}</span><span className="block text-sm text-muted">{[length(s.minutes, t), s.price].filter(Boolean).join(" · ")}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset aria-busy={!data}>
        <legend className="label">{g.day}</legend>
        {zone && <p className="-mt-1 mb-2 text-sm text-muted">{fill(g.zone, { city: (g.zones as Record<string, string>)[booking.tz] ?? booking.tz })}</p>}
        <div className="grid grid-cols-7 gap-1 @lg:gap-2" data-testid="booking-days">
          {(data?.days ?? Array.from({ length: WINDOW }, () => null)).map((d, i) => d ? (
            <button key={d.date} type="button" disabled={!d.times.length} aria-pressed={d.date === date} onClick={() => { setDate(d.date); setTime(""); setErr(""); }}
              aria-label={`${g.days[weekday(d.date)]}, ${dayMonth(d.date)}${d.times.length ? "" : `, ${g.noTimes}`}`} data-date={d.date} className={`min-h-14 ${chip(d.date === date)}`}>
              <span className="block text-xs">{g.daysShort[weekday(d.date)]}</span><span className="block text-[13px] font-semibold tabular-nums tracking-tighter @lg:text-base @lg:tracking-normal">{dayMonth(d.date)}</span>
            </button>
          ) : <span key={i} className="min-h-14 rounded-xl border border-line opacity-40" />)}
        </div>
        <div className="mt-2 flex justify-between gap-2">
          <button type="button" className="min-h-11 text-[15px] font-semibold text-brand-600 disabled:invisible" disabled={!canEarlier} onClick={() => shift(-WINDOW)}>← {g.earlier}</button>
          <button type="button" className="min-h-11 text-[15px] font-semibold text-brand-600 disabled:invisible" disabled={!canLater} onClick={() => shift(WINDOW)}>{g.later} →</button>
        </div>
      </fieldset>

      <fieldset>
        <legend className="label">{g.time}</legend>
        {!data ? <p className="text-muted" role="status">{g.loading}</p> : none ? <p className="text-muted" role="status">{g.full}</p> : (
          <div className="grid grid-cols-4 gap-2 @lg:grid-cols-6 @3xl:grid-cols-8" data-testid="booking-times">
            {day?.times.map((x) => <button key={x} type="button" aria-pressed={x === time} onClick={() => { setTime(x); setErr(""); }} className={`min-h-11 font-semibold tabular-nums ${chip(x === time)}`}>{x}</button>)}
          </div>
        )}
      </fieldset>

      {when && (
        <div className="grid gap-4 border-t border-line pt-5 @lg:grid-cols-2">
          <p className="text-[17px] font-semibold @lg:col-span-2" data-testid="booking-summary">{fill(g.summary, { service: chosen.name, when })}</p>
          <div><label className="label" htmlFor="bk-name">{g.name}</label><input id="bk-name" name="name" required minLength={2} maxLength={80} autoComplete="name" className="input" /></div>
          <div><label className="label" htmlFor="bk-phone">{g.phone}</label><input id="bk-phone" name="phone" type="tel" required minLength={7} maxLength={40} autoComplete="tel" placeholder="+998 90 123 45 67" className="input" /></div>
          <div className={booking.guests ? "" : "@lg:col-span-2"}><label className="label" htmlFor="bk-email">{g.email}</label><input id="bk-email" name="email" type="email" maxLength={120} autoComplete="email" className="input" /></div>
          {booking.guests && <div><label className="label" htmlFor="bk-guests">{g.guests}</label><input id="bk-guests" name="guests" type="number" inputMode="numeric" min={1} max={200} required defaultValue={2} className="input" /></div>}
          <div className="@lg:col-span-2"><label className="label" htmlFor="bk-note">{g.note}</label><textarea id="bk-note" name="note" rows={2} maxLength={500} className="input" /></div>
          {!verified && <PayLater className="@lg:col-span-2" />}
          <div className="@lg:col-span-2">
            <button className="btn btn-primary w-full @lg:w-auto" disabled={busy || preview}>{busy ? g.booking : booking.confirm ? g.ask : g.book}</button>
            <p className="mt-2 text-sm text-muted">{preview ? g.previewOnly : g.after}</p>
          </div>
        </div>
      )}
      {err && <p role="alert" className="text-[15px] text-red-700">{err}</p>}
    </form>
  );
}
