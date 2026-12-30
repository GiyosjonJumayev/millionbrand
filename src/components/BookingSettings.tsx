"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { AHEAD, clock, DURATIONS, length, MAX_SERVICES, minutesOf, NOTICES, STEPS, ZONES, type BookingService, type BookingSettings as Settings, type OpenDay } from "@/lib/bookingRules";
import { Switch } from "./builder/ui";

type Draft = Omit<BookingService, "minutes" | "places"> & { key: string; minutes: number; places: number };
let made = 0;
const blank = (places: number): Draft => ({ key: `new${++made}`, id: 0, name: "", minutes: 30, places, price: "" });

/** What can be booked, when the business is open, and the rules of booking. */
export function BookingSettings({ brandId, slug, settings, services, paid, live }: { brandId: number; slug: string; settings: Settings; services: BookingService[]; paid: boolean; live: boolean }) {
  const { t, href } = useI18n();
  const g = t.booking;
  const router = useRouter();
  const [s, setS] = useState(settings);
  const [list, setList] = useState<Draft[]>(() => (services.length ? services.map((x, i) => ({ ...x, key: `s${x.id || `c${i}`}` })) : [blank(settings.places)]));
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (v: Partial<Settings>) => { setMsg(null); setS((x) => ({ ...x, ...v })); };
  const day = (i: number, v: OpenDay | null) => set({ week: s.week.map((d, k) => (k === i ? v : d)) });
  const item = (key: string, v: Partial<Draft>) => { setMsg(null); setList((l) => l.map((x) => (x.key === key ? { ...x, ...v } : x))); };
  /** "00:00" as a closing time is the end of the day. */
  const time = (d: OpenDay, k: keyof OpenDay, v: string) => { const n = minutesOf(v); return Number.isNaN(n) ? d : { ...d, [k]: k === "to" && n === 0 ? 1440 : n }; };
  const show = (n: number) => clock(n % 1440);

  async function save() {
    setBusy(true); setMsg(null);
    // An empty last line is only a suggestion.
    const send = list.filter((x) => x.id || x.name.trim());
    const res = await fetch(`/api/brands/${brandId}/bookings`, { method: "PUT", body: JSON.stringify({ ...s, services: send }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { setMsg({ ok: false, text: (await res?.json().catch(() => null))?.error ?? g.failed }); return; }
    // New services now have an id: saving again must change them, not add them twice.
    const { services: now } = (await res.json()) as { services: BookingService[] };
    if (now.length) setList(now.map((x) => ({ ...x, key: `s${x.id}` })));
    setMsg({ ok: true, text: s.on && !paid ? g.needPlus : g.saved });
    router.refresh();
  }

  return (
    <div className="mt-6 max-w-3xl space-y-10">
      <div className="flex items-center justify-between gap-4 rounded-2xl bg-paper p-5">
        <span><span className="block text-lg font-semibold">{g.on}</span><span className="text-muted">{g.onHint}</span></span>
        <Switch on={s.on} label={g.on} onChange={(on) => set({ on })} />
      </div>
      {!paid && <p className="!mt-4 rounded-xl bg-amber-50 p-4 text-amber-950" data-testid="booking-plan">{g.needPlusText} <Link href={href(`/dashboard/brand/${brandId}/site?tab=plan`)} className="font-semibold underline underline-offset-4">{g.seePlans}</Link></p>}
      {paid && !live && <p className="!mt-4 rounded-xl bg-amber-50 p-4 text-amber-950">{g.notLive}</p>}

      <section>
        <h2 className="font-display text-2xl font-bold">{g.services}</h2>
        <p className="mt-1 text-muted">{g.servicesHint}</p>
        <ul className="mt-4 space-y-3">
          {list.map((x) => (
            <li key={x.key} className="card grid grid-cols-2 items-end gap-3 p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1fr)]" data-testid="service-row">
              <div className="col-span-2 sm:col-span-4"><label className="label" htmlFor={`n-${x.key}`}>{g.serviceName}</label><input id={`n-${x.key}`} className="input" maxLength={80} value={x.name} onChange={(e) => item(x.key, { name: e.target.value })} /></div>
              <div><label className="label" htmlFor={`m-${x.key}`}>{g.duration}</label>
                <select id={`m-${x.key}`} className="input" value={x.minutes} onChange={(e) => item(x.key, { minutes: Number(e.target.value) })}>{[...new Set([...DURATIONS, x.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{length(m, t)}</option>)}</select></div>
              <div><label className="label" htmlFor={`a-${x.key}`}>{g.atOnce}</label><input id={`a-${x.key}`} className="input" type="number" min={1} max={200} value={x.places || ""} onChange={(e) => item(x.key, { places: Number(e.target.value) })} /></div>
              <div><label className="label" htmlFor={`p-${x.key}`}>{g.price}</label><input id={`p-${x.key}`} className="input" maxLength={40} placeholder={g.pricePh} value={x.price} onChange={(e) => item(x.key, { price: e.target.value })} /></div>
              <button type="button" className="min-h-11 self-end text-[15px] font-semibold text-red-700 hover:underline" aria-label={`${g.removeService}: ${x.name}`} onClick={() => { setMsg(null); setList((l) => l.filter((y) => y.key !== x.key)); }}>{g.removeService}</button>
            </li>
          ))}
        </ul>
        {list.length < MAX_SERVICES && <button type="button" className="btn btn-ghost mt-3" data-testid="add-service" onClick={() => setList((l) => [...l, blank(s.places)])}>+ {g.addService}</button>}
        <div className="mt-6"><label className="label" htmlFor="bs-places">{g.places}</label><input id="bs-places" type="number" min={1} max={200} className="input !w-28" value={s.places || ""}
          onChange={(e) => { const n = Number(e.target.value); setList((l) => l.map((x) => (x.places === s.places ? { ...x, places: n } : x))); set({ places: n }); }} /><p className="mt-1 text-sm text-muted">{g.placesHint}</p></div>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">{g.week}</h2>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {s.week.map((d, i) => (
            <li key={i} className="py-3" data-testid={`day-${i}`}>
              <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2">
                <Switch on={!!d} label={g.days[i]} onChange={(on) => day(i, on ? { from: 540, to: 1080 } : null)} />
                <span className="font-semibold sm:w-28">{g.days[i]}</span>
                {d ? (
                  <>
                    <span className="flex w-full items-center gap-2 sm:w-auto sm:gap-4">
                    <Time label={`${g.days[i]}: ${g.from}`} value={show(d.from)} onChange={(v) => day(i, time(d, "from", v))} />
                    <span aria-hidden="true">–</span>
                    <Time label={`${g.days[i]}: ${g.to}`} value={show(d.to)} onChange={(v) => day(i, time(d, "to", v))} />
                    </span>
                    {d.breakFrom === undefined && <button type="button" className="min-h-11 text-[15px] font-semibold text-brand-600 hover:underline" onClick={() => day(i, { ...d, breakFrom: 780, breakTo: 840 })}>+ {g.breakAdd}</button>}
                  </>
                ) : <span className="text-muted">{g.closed}</span>}
              </div>
              {d?.breakFrom !== undefined && d.breakTo !== undefined && (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 sm:pl-16">
                  <span className="w-full text-[15px] text-muted sm:w-28">{g.breakFrom}</span>
                  <span className="flex w-full items-center gap-2 sm:w-auto sm:gap-4">
                  <Time label={`${g.days[i]}: ${g.breakFrom}`} value={show(d.breakFrom)} onChange={(v) => day(i, time(d, "breakFrom", v))} />
                  <span aria-hidden="true">–</span>
                  <Time label={`${g.days[i]}: ${g.breakTo}`} value={show(d.breakTo)} onChange={(v) => day(i, time(d, "breakTo", v))} />
                  </span>
                  <button type="button" className="min-h-11 text-[15px] font-semibold text-red-700 hover:underline" onClick={() => day(i, { from: d.from, to: d.to })}>{g.breakRemove}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {s.week[0] && <button type="button" className="mt-2 min-h-11 text-left text-[15px] font-semibold text-brand-600 hover:underline" onClick={() => set({ week: s.week.map((d) => (d ? { ...s.week[0]! } : null)) })}>{g.copyDays}</button>}

        <h3 className="mt-6 text-lg font-semibold">{g.off}</h3>
        <p className="text-muted">{g.offHint}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input type="date" aria-label={g.off} className="input !w-auto" value={date} onChange={(e) => setDate(e.target.value)} data-testid="off-date" />
          <button type="button" className="btn btn-ghost" disabled={!date} onClick={() => { set({ off: [...new Set([...s.off, date])].sort() }); setDate(""); }}>{g.offAdd}</button>
        </div>
        {s.off.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{s.off.map((d) => <li key={d}><button type="button" className="min-h-11 rounded-full bg-paper px-4 text-[15px] font-medium hover:bg-brand-50" aria-label={`${g.removeService}: ${d}`} onClick={() => set({ off: s.off.filter((x) => x !== d) })}>{d.split("-").reverse().join(".")} ✕</button></li>)}</ul>}
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">{g.rules}</h2>
        <fieldset className="mt-3">
          <legend className="label">{g.mode}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[false, true].map((v) => (
              <label key={String(v)} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2 ${s.confirm === v ? "border-brand-600 bg-brand-50" : "border-line"}`}>
                <input type="radio" name="bs-mode" className="h-5 w-5" checked={s.confirm === v} onChange={() => set({ confirm: v })} /> {v ? g.modeAsk : g.modeAuto}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-4 grid items-end gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="bs-step">{g.step}</label><select id="bs-step" className="input" value={s.step} onChange={(e) => set({ step: Number(e.target.value) })}>{STEPS.map((n) => <option key={n} value={n}>{length(n, t)}</option>)}</select></div>
          <div><label className="label" htmlFor="bs-notice">{g.notice}</label><select id="bs-notice" className="input" value={s.notice} onChange={(e) => set({ notice: Number(e.target.value) })}>{NOTICES.map((n) => <option key={n} value={n}>{n ? fill(g.noticeHours, { n }) : g.noticeNone}</option>)}</select></div>
          <div><label className="label" htmlFor="bs-ahead">{g.ahead}</label><select id="bs-ahead" className="input" value={s.days} onChange={(e) => set({ days: Number(e.target.value) })}>{AHEAD.map((n) => <option key={n} value={n}>{fill(g.aheadDays, { n })}</option>)}</select></div>
          <div><label className="label" htmlFor="bs-tz">{g.zoneLabel}</label><select id="bs-tz" className="input" value={s.tz} onChange={(e) => set({ tz: e.target.value })}>{ZONES.map((z) => <option key={z} value={z}>{g.zones[z]}</option>)}</select></div>
        </div>
        <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" className="h-5 w-5" checked={s.guests} onChange={(e) => set({ guests: e.target.checked })} /> {g.askGuests}</label>
        <div className="mt-3"><label className="label" htmlFor="bs-note">{g.noteLabel}</label><textarea id="bs-note" className="input" rows={2} maxLength={300} placeholder={g.notePh} value={s.note} onChange={(e) => set({ note: e.target.value })} /></div>
      </section>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-white/95 px-4 py-3 backdrop-blur">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save} data-testid="save-booking">{busy ? g.saving : g.saveSettings}</button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`min-w-0 flex-1 basis-60 text-[15px] font-semibold ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}{msg.ok && s.on && paid && live && <> <a href={href(`/b/${slug}#book`)} target="_blank" className="underline underline-offset-4">{g.viewPage}</a></>}</p>}
      </div>
    </div>
  );
}

const Time = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) =>
  <input type="time" step={300} required aria-label={label} className="input min-w-0 flex-1 tabular-nums sm:!w-auto sm:flex-none" value={value} onChange={(e) => onChange(e.target.value)} />;
