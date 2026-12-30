"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import type { BookingStatus, OwnerAction } from "@/lib/booking";
import { addDays, clock, dayMonth, length, weekday, type BookingService } from "@/lib/bookingRules";

export type Row = {
  id: number; date: string; min: number; minutes: number; service: string; name: string; phone: string; email: string; guests: number | null; note: string;
  status: BookingStatus; byOwner: boolean; byCustomer: boolean; reminder: "telegram" | "email" | "none"; started: boolean;
};
const TONE: Record<BookingStatus, string> = { pending: "bg-amber-100 text-amber-900", confirmed: "bg-emerald-100 text-emerald-900", done: "bg-brand-50 text-brand-700", missed: "bg-paper text-muted", declined: "bg-paper text-muted", cancelled: "bg-paper text-muted" };

/** The owner's bookings: requests to answer first, then day by day, then the past; and a form for bookings made by phone. */
export function BookingList({ brandId, next, past, today, services, on, guests }: { brandId: number; next: Row[]; past: Row[]; today: string; services: BookingService[]; on: boolean; guests: boolean }) {
  const { t } = useI18n();
  const g = t.booking;
  const router = useRouter();
  const [busy, setBusy] = useState(0);
  const [ask, setAsk] = useState<{ id: number; action: OwnerAction } | null>(null);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const api = `/api/brands/${brandId}/bookings`;

  async function send(method: "PATCH" | "POST", body: object) {
    setMsg(null);
    const res = await fetch(api, { method, body: JSON.stringify(body) }).catch(() => null);
    if (!res?.ok) setMsg({ ok: false, text: (await res?.json().catch(() => null))?.error ?? g.failed });
    router.refresh();
    return !!res?.ok;
  }
  async function act(id: number, action: OwnerAction) { setBusy(id); setAsk(null); await send("PATCH", { id, action }); setBusy(0); }
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(-1);
    if (await send("POST", Object.fromEntries(new FormData(form)))) { setAdding(false); setMsg({ ok: true, text: g.added }); }
    setBusy(0);
  }

  const dayName = (d: string) => `${d === today ? `${g.today}, ` : d === addDays(today, 1) ? `${g.tomorrow}, ` : ""}${g.days[weekday(d)]}, ${dayMonth(d)}`;
  const button = (r: Row, action: OwnerAction, label: string, cls: string) => (
    <button key={action} type="button" className={`btn !min-h-11 ${cls}`} disabled={busy === r.id} data-testid={`do-${action}`}
      onClick={() => (action === "decline" || action === "cancel" ? setAsk({ id: r.id, action }) : void act(r.id, action))}>{label}</button>
  );

  const row = (r: Row, withDay = false) => (
    <li key={r.id} className="flex flex-wrap items-start gap-x-5 gap-y-3 p-4" data-testid="booking-row" data-status={r.status}>
      <div className="w-24 shrink-0">
        {withDay && <p className="text-sm font-semibold">{g.daysShort[weekday(r.date)]}, {dayMonth(r.date)}</p>}
        <p className="font-display text-2xl font-bold tabular-nums leading-tight">{clock(r.min)}</p>
        <p className="text-sm text-muted">{length(r.minutes, t)}</p>
      </div>
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2"><span className="break-words text-[17px] font-semibold">{r.name}</span><span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${TONE[r.status]}`}>{r.byCustomer ? g.byCustomer : g.status[r.status]}</span></p>
        <p>{r.service}{r.guests ? ` · ${g.guests}: ${r.guests}` : ""}</p>
        {r.phone && <p><a className="font-semibold text-brand-600 hover:underline" href={`tel:${r.phone.replace(/[^\d+]/g, "")}`}>{r.phone}</a></p>}
        {r.note && <p className="mt-1 whitespace-pre-line text-[15px] text-ink/80">{r.note}</p>}
        <p className="mt-1 text-sm text-muted">{[!r.started && (r.status === "pending" || r.status === "confirmed") ? g.reminder[r.reminder] : "", r.byOwner ? g.byYou : ""].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {ask?.id === r.id ? (
          <>
            <span className="text-[15px] font-semibold">{r.reminder === "none" ? g.sureCall : g.sure}</span>
            <button type="button" className="btn !min-h-11 bg-red-700 text-white hover:bg-red-800" onClick={() => act(r.id, ask.action)} data-testid="sure">{g.yes}</button>
            <button type="button" className="btn btn-ghost !min-h-11" onClick={() => setAsk(null)}>{g.no}</button>
          </>
        ) : (
          <>
            {r.status === "pending" && !r.started && [button(r, "confirm", g.confirm, "btn-primary"), button(r, "decline", g.decline, "btn-ghost")]}
            {r.status === "confirmed" && !r.started && button(r, "cancel", g.cancelOwner, "btn-ghost")}
            {r.started && (r.status === "confirmed" || r.status === "missed") && button(r, "done", g.came, "btn-ghost")}
            {r.started && (r.status === "confirmed" || r.status === "done") && button(r, "missed", g.missed, "btn-ghost")}
          </>
        )}
      </div>
    </li>
  );
  const list = (rows: Row[], withDay = false) => <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">{rows.map((r) => row(r, withDay))}</ul>;

  const waiting = next.filter((r) => r.status === "pending" && !r.started);
  const rest = next.filter((r) => !waiting.includes(r));
  const days = [...new Set(rest.map((r) => r.date))];

  return (
    <div className="mt-6">
      <button type="button" className="btn btn-primary" aria-expanded={adding} onClick={() => { setAdding(!adding); setMsg(null); }} data-testid="add-booking">+ {g.add}</button>
      {adding && (services.length ? (
        <form onSubmit={add} className="card mt-4 grid gap-4 p-5 sm:grid-cols-2" data-testid="add-booking-form">
          <p className="text-muted sm:col-span-2">{g.addLead}</p>
          <div className="sm:col-span-2"><label className="label" htmlFor="ab-service">{g.service}</label><select id="ab-service" name="service" className="input">{services.map((s) => <option key={s.id} value={s.id}>{s.name} ({length(s.minutes, t)})</option>)}</select></div>
          <div><label className="label" htmlFor="ab-date">{g.date}</label><input id="ab-date" name="date" type="date" required defaultValue={today} className="input" /></div>
          <div><label className="label" htmlFor="ab-time">{g.time}</label><input id="ab-time" name="time" type="time" required className="input" /></div>
          <div><label className="label" htmlFor="ab-name">{g.customer}</label><input id="ab-name" name="name" required minLength={2} maxLength={80} className="input" autoComplete="off" /></div>
          <div><label className="label" htmlFor="ab-phone">{g.customerPhone}</label><input id="ab-phone" name="phone" type="tel" maxLength={40} className="input" autoComplete="off" /></div>
          <div className={guests ? "" : "sm:col-span-2"}><label className="label" htmlFor="ab-email">{g.customerEmail}</label><input id="ab-email" name="email" type="email" maxLength={120} className="input" autoComplete="off" /></div>
          {guests && <div><label className="label" htmlFor="ab-guests">{g.guests}</label><input id="ab-guests" name="guests" type="number" min={1} max={200} className="input" /></div>}
          <div className="sm:col-span-2"><label className="label" htmlFor="ab-note">{g.note}</label><input id="ab-note" name="note" maxLength={500} className="input" autoComplete="off" /></div>
          <div className="sm:col-span-2"><button className="btn btn-primary" disabled={busy === -1}>{busy === -1 ? g.saving : g.save}</button></div>
        </form>
      ) : <p className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-950">{g.needServices}</p>)}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-4 text-[17px] font-semibold ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}

      {waiting.length > 0 && <section className="mt-8" data-testid="waiting"><h2 className="font-display text-2xl font-bold">{g.waiting} ({waiting.length})</h2>{list(waiting, true)}</section>}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-bold">{g.upcoming}</h2>
        {days.length === 0 && <p className="mt-2 rounded-2xl bg-paper p-6 text-muted">{on ? g.none : g.noneOff}</p>}
        {days.map((d) => <div key={d} className="mt-4"><h3 className="font-semibold">{dayName(d)}</h3>{list(rest.filter((r) => r.date === d))}</div>)}
      </section>
      {past.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer font-display text-xl font-bold">{g.history} ({past.length}{past.length === 100 ? "+" : ""})</summary>
          {list(past, true)}
        </details>
      )}
    </div>
  );
}
