"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import type { ButtonKind } from "@/lib/design";
import { Honeypot } from "../Honeypot";
import { PayLater } from "../PayLater";
import { campaign, tapLead, type LeadTap } from "../LeadLink";
import type { ReadyButton } from "./types";

const ICON: Record<ButtonKind, string> = {
  message: "M4 5h16v11H9l-5 4z",
  call: "M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z",
  whatsapp: "M4 20l1.3-4A8 8 0 1 1 8.5 19zM9 9c0 3 3 6 6 6",
  telegram: "M21 4 3 11l6 2 2 6 3-4 5 4zM9 13l8-6",
  website: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  map: "M12 21s7-6.5 7-11.5A7 7 0 0 0 5 9.5C5 14.5 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  order: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0",
  book: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  email: "M3 6h18v12H3zM3 7l9 6 9-6",
  vcard: "M4 5h16v14H4zM9 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 16c1-2 5-2 6 0M15 9h3M15 13h3",
  link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
};
export const ButtonIcon = ({ kind, size = 18 }: { kind: ButtonKind; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0"><path d={ICON[kind]} /></svg>
);

const TAP: Partial<Record<ButtonKind, LeadTap>> = { call: "call", whatsapp: "whatsapp", telegram: "telegram", website: "website", map: "map", link: "link", email: "link" };
const OPEN = "mb-contact";
/** Opens the page's contact form, with a message to start from if there is one. */
export const openContact = (brandId: number, message = "") => window.dispatchEvent(new CustomEvent(OPEN, { detail: { brandId, message } }));
const TEST: Partial<Record<ButtonKind, string>> = { call: "call", whatsapp: "whatsapp", map: "map", website: "website" };

type Card = { name: string; phone: string; email: string; website: string; address: string };

/** Downloads the brand as a contact, ready to add to a phone's address book. */
function saveContact(c: Card) {
  const esc = (s: string) => s.replace(/([\\,;])/g, "\\$1").replace(/\n/g, "\\n");
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${esc(c.name)};;;;`, `FN:${esc(c.name)}`, `ORG:${esc(c.name)}`, c.phone && `TEL;TYPE=WORK:${esc(c.phone)}`, c.email && `EMAIL:${esc(c.email)}`,
    c.website && `URL:${c.website}`, c.address && `ADR;TYPE=WORK:;;${esc(c.address)};;;;`, "END:VCARD"].filter(Boolean);
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/vcard" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${c.name}.vcf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The owner's buttons. `hero` is a short row beside the name, `card` the full list with the contact details,
 * `stack` the big list of a link page, and `bar` stays at the bottom of the screen on phones.
 */
export function PageButtons({ brandId, buttons, card, variant, onDark }: { brandId: number; buttons: ReadyButton[]; card: Card; variant: "hero" | "card" | "stack" | "bar"; onDark?: boolean }) {
  if (!buttons.length) return null;
  const cls = (i: number) => {
    if (i === 0) return "btn btn-primary";
    return onDark ? "btn bg-white/15 text-white ring-1 ring-white/40 hover:bg-white/25" : "btn btn-ghost";
  };
  const size = { hero: "", card: "w-full !whitespace-normal text-center py-2", stack: "w-full !min-h-14 !whitespace-normal text-lg py-2", bar: "min-w-0 flex-1 !px-2 text-sm" }[variant];
  const wrap = { hero: "flex flex-wrap gap-2", card: "grid gap-2", stack: "grid gap-3", bar: "flex gap-2" }[variant];
  return (
    <div className={wrap} data-testid={`buttons-${variant}`}>
      {buttons.map((b, i) => {
        const text = variant === "card" ? b.long : b.label;
        const inner = <>{variant !== "bar" && <ButtonIcon kind={b.kind} />}<span className={variant === "bar" ? "truncate" : ""}>{text}</span></>;
        const c = `${cls(i)} ${size}`;
        const test = variant === "card" || variant === "stack" ? TEST[b.kind] : undefined;
        if (b.kind === "message") return <button key={b.id} type="button" className={c} onClick={() => openContact(brandId)}>{inner}</button>;
        if (b.kind === "vcard") return <button key={b.id} type="button" className={c} onClick={() => saveContact(card)}>{inner}</button>;
        const tap = TAP[b.kind];
        const out = /^https?:/.test(b.href);
        return (
          <a key={b.id} href={b.href} className={c} data-testid={test} onClick={tap ? () => tapLead(brandId, tap) : undefined}
            {...(out ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}>{inner}</a>
        );
      })}
    </div>
  );
}

const post = async (url: string, body: object) => {
  const res = await fetch(url, { method: "POST", body: JSON.stringify(body) }).catch(() => null);
  return res?.ok ? null : ((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
};

/** The contact form, opened by any "message" button on the page. */
export function ContactDialog({ brandId, name, verified }: { brandId: number; name: string; verified: boolean }) {
  const { t } = useI18n();
  const b = t.brand;
  const dlg = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [start, setStart] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail; if (d.brandId === brandId) { setSent(false); setErr(""); setStart(d.message); setOpen(true); } };
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, [brandId]);
  useEffect(() => { if (open && dlg.current && !dlg.current.open) dlg.current.showModal(); }, [open]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr("");
    const failed = await post("/api/enquiries", { ...Object.fromEntries(new FormData(e.currentTarget)), brandId, campaign: campaign() });
    setBusy(false);
    if (failed === null) setSent(true); else setErr(failed || t.page.failed);
  }

  return (
    <dialog ref={dlg} onClose={() => setOpen(false)} aria-labelledby="contact-title" className="surface m-auto w-[min(480px,calc(100vw-24px))] rounded-2xl p-0 text-ink backdrop:bg-black/60">
      {open && (
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <h2 id="contact-title" className="font-display text-2xl font-bold">{b.contact}</h2>
            <button type="button" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-paper" aria-label={t.page.close} onClick={() => dlg.current?.close()}>✕</button>
          </div>
          {sent ? <p role="status" className="mt-4 text-[17px] text-emerald-700">{fill(b.sent, { name })}</p> : (
            <form className="relative mt-4 space-y-3" onSubmit={submit}>
              <Honeypot />
              <div><label className="label" htmlFor="enq-name">{b.yourName}</label><input id="enq-name" name="name" required autoComplete="name" className="input" /></div>
              <div><label className="label" htmlFor="enq-email">{b.yourEmail}</label><input id="enq-email" name="email" type="email" required autoComplete="email" className="input" /></div>
              <div><label className="label" htmlFor="enq-phone">{b.yourPhone}</label><input id="enq-phone" name="phone" type="tel" autoComplete="tel" className="input" /></div>
              <div><label className="label" htmlFor="enq-msg">{b.message}</label><textarea id="enq-msg" name="message" required rows={4} defaultValue={start} className="input" /></div>
              {!verified && <PayLater />}
              {err && <p role="alert" className="text-[15px] text-red-700">{err}</p>}
              <button disabled={busy} className="btn btn-primary w-full">{busy ? b.sending : b.send}</button>
            </form>
          )}
        </div>
      )}
    </dialog>
  );
}

/** A request section: name, phone, what for and when. It reaches the owner's inbox like any message. */
export function RequestForm({ brandId, name, verified, title, options, label }: { brandId: number; name: string; verified: boolean; title: string; options: string[]; label: string }) {
  const { t } = useI18n();
  const g = t.builder.request;
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setState("busy"); setErr("");
    const message = [title, f.what && `${g.what}: ${f.what}`, f.when && `${g.when}: ${f.when.replace("T", " ")}`, f.note].filter(Boolean).join("\n");
    const failed = await post("/api/enquiries", { brandId, name: f.name, phone: f.phone, message, company_site: f.company_site, campaign: campaign() });
    setState(failed === null ? "sent" : "idle");
    if (failed !== null) setErr(failed || t.page.failed);
  }

  if (state === "sent") return <p role="status" className="mt-4 text-[17px] font-semibold text-emerald-700">{fill(t.brand.sent, { name })}</p>;
  return (
    <form className="relative mt-5 grid gap-4 @lg:grid-cols-2" onSubmit={submit} data-testid="request-form">
      <Honeypot />
      <div><label className="label" htmlFor="rq-name">{t.brand.yourName}</label><input id="rq-name" name="name" required maxLength={80} autoComplete="name" className="input" /></div>
      <div><label className="label" htmlFor="rq-phone">{g.phone}</label><input id="rq-phone" name="phone" type="tel" required minLength={7} maxLength={40} autoComplete="tel" placeholder="+998 90 123 45 67" className="input" /></div>
      {options.length > 0 && (
        <div><label className="label" htmlFor="rq-what">{g.what}</label>
          <select id="rq-what" name="what" className="input">{options.map((o) => <option key={o}>{o}</option>)}</select></div>
      )}
      <div className={options.length ? "" : "@lg:col-span-2"}><label className="label" htmlFor="rq-when">{g.when}</label><input id="rq-when" name="when" type="datetime-local" className="input" /></div>
      <div className="@lg:col-span-2"><label className="label" htmlFor="rq-note">{g.note}</label><textarea id="rq-note" name="note" rows={3} maxLength={1000} className="input" /></div>
      {!verified && <PayLater className="@lg:col-span-2" />}
      {err && <p role="alert" className="text-[15px] text-red-700 @lg:col-span-2">{err}</p>}
      <div className="@lg:col-span-2"><button className="btn btn-primary w-full @lg:w-auto" disabled={state === "busy"}>{state === "busy" ? t.brand.sending : label || g.send}</button></div>
    </form>
  );
}

/** Days, hours and minutes until the event. Drawn after load, because the server doesn't know the visitor's clock. */
export function Countdown({ at }: { at: string }) {
  const { t } = useI18n();
  const g = t.builder.countdown;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = now === null ? null : Math.max(0, Math.floor((Date.parse(at) - now) / 1000));
  if (left === 0) return <p className="font-display text-xl font-bold" data-testid="countdown">{g.started}</p>;
  const parts = left === null ? [null, null, null, null] : [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
  return (
    <div className="flex gap-2" role="timer" data-testid="countdown">
      {parts.map((n, i) => (
        <div key={i} className="surface min-w-16 rounded-xl border border-line px-2 py-2 text-center">
          <span className="block font-display text-3xl font-extrabold tabular-nums">{n === null ? "–" : String(n).padStart(2, "0")}</span>
          <span className="text-xs text-muted">{g.units[i]}</span>
        </div>
      ))}
    </div>
  );
}

/** A YouTube video. Nothing is loaded from YouTube until the visitor presses play. */
export function Video({ id, title, poster }: { id: string; title: string; poster: string | null }) {
  const { t } = useI18n();
  const [on, setOn] = useState(false);
  if (on) return <iframe className="mt-4 aspect-video w-full rounded-2xl" src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`} title={title} allow="autoplay; encrypted-media; fullscreen" allowFullScreen />;
  return (
    <button type="button" onClick={() => setOn(true)} data-testid="video" aria-label={`${t.builder.play}: ${title}`} className="group relative mt-4 grid aspect-video w-full place-items-center overflow-hidden rounded-2xl bg-black text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {poster && <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />}
      <span className="relative grid h-20 w-20 place-items-center rounded-full bg-white text-black transition group-hover:scale-105">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z" /></svg>
      </span>
      <span className="absolute bottom-3 left-4 text-sm">{t.builder.videoNote}</span>
    </button>
  );
}

/** "Report this brand", at the foot of every page whatever its design. */
export function ReportBrand({ brandId }: { brandId: number }) {
  const { t } = useI18n();
  const b = t.brand;
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const failed = await post("/api/reports", { ...Object.fromEntries(new FormData(e.currentTarget)), brandId });
    setMsg(failed === null ? { ok: true, text: b.reported } : { ok: false, text: failed || t.page.failed });
    if (failed === null) setOpen(false);
  }
  return (
    <div>
      <button type="button" aria-expanded={open} className="text-sm text-muted underline-offset-2 hover:underline" onClick={() => { setOpen(!open); setMsg(null); }}>{b.report}</button>
      {open && (
        <form className="relative mt-3 max-w-md space-y-3" onSubmit={submit}>
          <Honeypot />
          <div>
            <label className="label" htmlFor="rep-reason">{b.reportWhat}</label>
            <select id="rep-reason" name="reason" className="input" defaultValue="fake">
              {(Object.keys(b.reasons) as (keyof typeof b.reasons)[]).map((k) => <option key={k} value={k}>{b.reasons[k]}</option>)}
            </select>
          </div>
          <div><label className="label" htmlFor="rep-details">{b.details}</label><textarea id="rep-details" name="details" rows={3} className="input" /></div>
          <button className="btn btn-ghost">{b.sendReport}</button>
        </form>
      )}
      {msg && <p role="status" className={`mt-2 text-[15px] ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
