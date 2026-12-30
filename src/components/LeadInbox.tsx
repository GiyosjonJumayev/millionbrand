"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill, INTL } from "@/i18n/config";
import type { Lead, LeadKind, LeadStatus } from "@/lib/leads";

const KINDS: LeadKind[] = ["message", "order", "whatsapp", "call", "website", "map", "telegram", "link", "booking"];
/** Leads that come with a name and a way to reach the person, unlike a tap on a button. */
const NAMED: LeadKind[] = ["message", "order", "booking"];
const STATUSES: LeadStatus[] = ["new", "contacted", "won", "lost"];
const ICON: Record<LeadKind, string> = { message: "✉", order: "🛒", whatsapp: "◍", call: "☎", website: "↗", map: "⌖", telegram: "➤", link: "🔗", booking: "📅" };
const TONE: Record<LeadStatus, string> = { new: "bg-brand-600 text-white", contacted: "bg-amber-100 text-amber-900", won: "bg-emerald-100 text-emerald-900", lost: "bg-paper text-muted" };

type Summary = { total: number; fresh: number; won: number; by: Record<LeadKind, number> };

/** The owner's leads: what each visitor did, its status, a note, filters, CSV and Telegram alert settings. */
export function LeadInbox({ initial, summary, brands, alerts }: { initial: Lead[]; summary: Summary; brands: { id: number; name: string }[]; alerts: "all" | "messages" | "off" | null }) {
  const { lang, t, href } = useI18n();
  const g = t.leads;
  const [rows, setRows] = useState(initial);
  const [kind, setKind] = useState<LeadKind | "">("");
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [brand, setBrand] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [alertSet, setAlertSet] = useState(alerts);
  const [err, setErr] = useState("");

  const shown = useMemo(() => rows.filter((r) => (!kind || r.kind === kind) && (!status || r.status === status) && (!brand || r.brand_id === brand)), [rows, kind, status, brand]);

  async function patch(id: number, v: { status?: LeadStatus; note?: string }) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...v } : r)));
    const res = await fetch(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify(v) });
    if (!res.ok) setErr((await res.json().catch(() => ({}))).error ?? g.failed);
  }
  async function saveAlerts(v: "all" | "messages" | "off") {
    setAlertSet(v);
    const res = await fetch("/api/leads/settings", { method: "PUT", body: JSON.stringify({ alerts: v }) });
    if (!res.ok) setErr((await res.json().catch(() => ({}))).error ?? g.failed);
  }
  const when = (s: string) => new Date(s.replace(" ", "T") + "Z").toLocaleString(INTL[lang], { dateStyle: "medium", timeStyle: "short" });
  const csv = `/api/leads/export?${new URLSearchParams(Object.entries({ kind, status, brand: brand ? String(brand) : "" }).filter(([, v]) => v))}`;
  const chip = (on: boolean) => `shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${on ? "border-ink bg-ink text-white" : "border-line bg-white hover:bg-paper"}`;

  return (
    <div className="mt-6">
      <section aria-labelledby="lead-sum" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <h2 id="lead-sum" className="sr-only">{g.summary}</h2>
        <div className="card col-span-2 p-4 sm:col-span-3 lg:col-span-1" data-testid="lead-total">
          <p className="text-sm text-muted">{g.last30}</p>
          <p className="font-display text-3xl font-extrabold">{summary.total}</p>
          <p className="text-sm text-muted">{fill(g.newWon, { fresh: summary.fresh, won: summary.won })}</p>
        </div>
        {KINDS.map((k) => (
          <div key={k} className="card p-4">
            <p className="text-sm text-muted"><span aria-hidden="true">{ICON[k]}</span> {g.kinds[k]}</p>
            <p className="font-display text-2xl font-bold">{summary.by[k]}</p>
          </div>
        ))}
      </section>

      {alertSet && (
        <div className="card mt-4 flex flex-wrap items-center gap-3 p-4">
          <label htmlFor="lead-alerts" className="text-[15px] font-semibold">{g.alerts}</label>
          <select id="lead-alerts" className="input w-auto" value={alertSet} onChange={(e) => saveAlerts(e.target.value as "all" | "messages" | "off")}>
            <option value="all">{g.alertsAll}</option>
            <option value="messages">{g.alertsMessages}</option>
            <option value="off">{g.alertsOff}</option>
          </select>
          <span className="text-sm text-muted">{g.alertsHint}</span>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="flex gap-2 overflow-x-auto" role="group" aria-label={g.kind}>
          <button className={chip(!kind)} aria-pressed={!kind} onClick={() => setKind("")}>{g.all}</button>
          {KINDS.map((k) => <button key={k} className={chip(kind === k)} aria-pressed={kind === k} onClick={() => setKind(kind === k ? "" : k)}>{g.kinds[k]}</button>)}
        </div>
        <label className="sr-only" htmlFor="lead-status">{g.status}</label>
        <select id="lead-status" className="input ml-auto w-auto" value={status} onChange={(e) => setStatus(e.target.value as LeadStatus | "")}>
          <option value="">{g.allStatuses}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{g.statuses[s]}</option>)}
        </select>
        {brands.length > 1 && (
          <>
            <label className="sr-only" htmlFor="lead-brand">{g.brand}</label>
            <select id="lead-brand" className="input w-auto" value={brand} onChange={(e) => setBrand(Number(e.target.value))}>
              <option value={0}>{g.allBrands}</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </>
        )}
        <a href={csv} className="btn btn-ghost" download>{g.csv}</a>
      </div>
      {err && <p role="alert" className="mt-3 text-sm text-red-700">{err}</p>}

      {shown.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-paper p-8 text-center text-muted">{rows.length ? g.noMatch : g.empty}</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line" data-testid="lead-list">
          {shown.map((l) => {
            const isOpen = open === l.id;
            return (
              <li key={l.id} className={l.status === "new" ? "bg-brand-50/60" : ""} data-kind={l.kind}>
                <div className="flex flex-wrap items-start gap-3 p-4">
                  <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-white text-lg">{ICON[l.kind]}</span>
                  <button className="min-w-0 flex-1 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : l.id)}>
                    <span className="flex flex-wrap items-baseline gap-x-3">
                      <span className={l.status === "new" ? "font-bold" : "font-medium"}>{NAMED.includes(l.kind) ? l.name : fill(g.tapped, { what: g.kinds[l.kind] })}</span>
                      {/* Browsers and the server can spell dates differently (Uzbek month names), so the browser's wins. */}
                      <span className="text-sm text-muted" suppressHydrationWarning>{when(l.created_at)}</span>
                    </span>
                    <span className="block text-sm text-muted">{(l.kind === "order" || l.kind === "booking") && <span className="mr-2 rounded-full bg-sun/30 px-2 py-0.5 text-xs font-semibold text-ink">{g.kinds[l.kind]}</span>}{fill(t.owner.forBrand, { brand: l.brand })}</span>
                    {l.message && <span className={`mt-1 block text-[15px] ${isOpen ? "whitespace-pre-line" : "truncate"}`}>{l.message}</span>}
                    {l.note && !isOpen && <span className="mt-1 block truncate text-sm italic text-muted">{l.note}</span>}
                  </button>
                  <label className="sr-only" htmlFor={`ls-${l.id}`}>{g.status}</label>
                  <select id={`ls-${l.id}`} value={l.status} onChange={(e) => patch(l.id, { status: e.target.value as LeadStatus })}
                    className={`rounded-full border-0 px-3 py-1.5 text-sm font-semibold ${TONE[l.status]}`} data-testid="lead-status">
                    {STATUSES.map((s) => <option key={s} value={s}>{g.statuses[s]}</option>)}
                  </select>
                </div>
                {isOpen && (
                  <div className="space-y-3 px-4 pb-4 pl-16">
                    {NAMED.includes(l.kind) && (
                      <div className="flex flex-wrap gap-2">
                        {l.email && <a className="btn btn-primary !min-h-10" href={`mailto:${l.email}?subject=${encodeURIComponent(l.brand)}`} onClick={() => l.status === "new" && patch(l.id, { status: "contacted" })}>{t.owner.reply}</a>}
                        {l.phone && <a className="btn btn-ghost !min-h-10" href={`tel:${l.phone.replace(/[^\d+]/g, "")}`} onClick={() => l.status === "new" && patch(l.id, { status: "contacted" })}>{t.owner.call} {l.phone}</a>}
                        {l.email && <span className="self-center text-sm text-muted">{l.email}</span>}
                        {l.kind === "booking" && <a className="btn btn-ghost !min-h-10" href={href(`/dashboard/brand/${l.brand_id}/booking`)}>{t.booking.openList}</a>}
                      </div>
                    )}
                    {!NAMED.includes(l.kind) && <p className="text-sm text-muted">{g.tapNote}</p>}
                    <div>
                      <label className="label" htmlFor={`ln-${l.id}`}>{g.note}</label>
                      <input id={`ln-${l.id}`} className="input" maxLength={500} defaultValue={l.note} placeholder={g.notePh}
                        onBlur={(e) => { if (e.target.value !== l.note) patch(l.id, { note: e.target.value }); }} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
