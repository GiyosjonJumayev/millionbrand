"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import type { Design, Plan } from "@/lib/design";
import type { Change } from "./state";
import { Field, PlanTag, Switch } from "./ui";

export type CampaignRow = { id: number; code: string; name: string; visits: number; leads: number };

/** The page as an advert: an announcement bar, campaign links that count results, and ways to bring visitors in. */
export function AdvertsTab({ brandId, slug, design, change, have, campaigns: given, site, onPlan }: {
  brandId: number; slug: string; design: Design; change: Change; have: Plan; campaigns: CampaignRow[]; site: string; onPlan: () => void;
}) {
  const { t, lang, href } = useI18n();
  const g = t.builder;
  const n = design.notice;
  const notice = (v: Partial<Design["notice"]>, key?: string) => change((d) => ({ ...d, design: { ...d.design, notice: { ...d.design.notice, ...v } } }), key && `notice.${key}`);
  const [list, setList] = useState(given);
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");

  async function call(url: string, init: RequestInit) {
    setErr("");
    const res = await fetch(url, init).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (res?.ok) setList(j.campaigns); else setErr(j?.error ?? t.page.failed);
    return !!res?.ok;
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (await call(`/api/brands/${brandId}/campaigns`, { method: "POST", body: JSON.stringify({ name }) })) setName("");
  }
  const link = (code: string) => `${site}/${lang}/b/${slug}?c=${code}`;

  return (
    <div className="space-y-8">
      <section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold">{g.notice} <PlanTag plan="pro" have={have} /></h2>
          <Switch on={n.on} label={g.notice} onChange={(on) => notice({ on })} />
        </div>
        <p className="text-sm text-muted">{g.noticeHint}</p>
        {n.on && (
          <div className="mt-4 space-y-4">
            <Field id="nt-text" label={t.page.sectionBody}><input id="nt-text" className="input" maxLength={160} value={n.text} placeholder={g.noticePh} onChange={(e) => notice({ text: e.target.value }, "text")} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="nt-label" label={g.buttonText}><input id="nt-label" className="input" maxLength={40} value={n.label} placeholder={g.noticeMore} onChange={(e) => notice({ label: e.target.value }, "label")} /></Field>
              <Field id="nt-url" label={g.buttonLink}><input id="nt-url" type="url" className="input" value={n.url} placeholder="https://…" onChange={(e) => notice({ url: e.target.value }, "url")} /></Field>
            </div>
            <Field id="nt-until" label={g.noticeUntil}><input id="nt-until" type="date" className="input" value={n.until} onChange={(e) => notice({ until: e.target.value })} /></Field>
          </div>
        )}
      </section>

      <section>
        <h2 className="flex items-center gap-2 font-display text-xl font-bold">{g.campaigns} <PlanTag plan="pro" have={have} /></h2>
        <p className="text-sm text-muted">{g.campaignsHint}</p>
        {have === "pro" ? (
          <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-48"><Field id="cp-name" label={g.campaignName}><input id="cp-name" className="input" required minLength={2} maxLength={60} value={name} placeholder={g.campaignPh} onChange={(e) => setName(e.target.value)} /></Field></div>
            <button className="btn btn-primary">{g.campaignAdd}</button>
          </form>
        ) : <button type="button" className="btn btn-sun mt-3" onClick={onPlan}>{g.getPro}</button>}
        {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
        <ul className="mt-4 space-y-3">
          {list.map((c) => (
            <li key={c.id} className="rounded-xl border border-line p-3" data-testid="campaign">
              <div className="flex items-center justify-between gap-3"><span className="min-w-0 truncate font-semibold">{c.name}</span>
                <button type="button" className="grid h-10 w-9 shrink-0 place-items-center rounded-lg text-red-700 hover:bg-paper" aria-label={`${t.page.delete}: ${c.name}`} onClick={() => call(`/api/brands/${brandId}/campaigns?id=${c.id}`, { method: "DELETE" })}>✕</button></div>
              <dl className="mt-1 flex gap-6 text-[15px]">
                <div><dt className="text-muted">{g.visits}</dt><dd className="font-display text-2xl font-bold tabular-nums" data-testid="campaign-visits">{c.visits}</dd></div>
                <div><dt className="text-muted">{g.contacts}</dt><dd className="font-display text-2xl font-bold tabular-nums" data-testid="campaign-leads">{c.leads}</dd></div>
                <div><dt className="text-muted">{g.rate}</dt><dd className="font-display text-2xl font-bold tabular-nums">{c.visits ? `${Math.round((c.leads / c.visits) * 100)}%` : "–"}</dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-ghost !min-h-10" onClick={() => { navigator.clipboard?.writeText(link(c.code)); setCopied(c.code); setTimeout(() => setCopied(""), 2000); }}>{copied === c.code ? t.brand.copied : g.copyLink}</button>
                <a className="btn btn-ghost !min-h-10" href={`/api/qr/${slug}?lang=${lang}&c=${c.code}&download`} download>{t.owner.qrDownload}</a>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-brand-900 p-5 text-white">
        <h2 className="font-display text-xl font-bold">{g.bringTitle}</h2>
        <p className="mt-1 text-white/80">{g.bringText}</p>
        <Link href={href(`/dashboard/brand/${brandId}/promote`)} className="btn btn-sun mt-4">{g.bringBtn}</Link>
      </section>
    </div>
  );
}
