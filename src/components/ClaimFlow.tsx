"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { Honeypot } from "./Honeypot";
import { QuickAccount } from "./QuickAccount";

type Answer = { ok?: boolean; to?: string; removed?: boolean; pending?: boolean; error?: string };
async function post(url: string, body: BodyInit): Promise<{ ok: boolean; json: Answer }> {
  const res = await fetch(url, { method: "POST", body });
  return { ok: res.ok, json: await res.json().catch(() => ({})) };
}

/** Sends a code to the address on the page and takes it back. */
function EmailCode({ id, purpose, email, text, button, onCode }: {
  id: number; purpose: "claim" | "remove"; email: string; text: string; button: string; onCode: (code: string) => Promise<string | null>;
}) {
  const { t } = useI18n();
  const l = t.listings;
  const [to, setTo] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true); setErr("");
    const { ok, json } = await post(`/api/listings/${id}/code`, JSON.stringify({ purpose }));
    setBusy(false);
    if (ok) { setTo(json.to!); setCode(""); } else setErr(json.error ?? l.admin.failed);
  }
  async function use(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const problem = await onCode(code);
    if (problem) { setErr(problem); setBusy(false); }
  }

  return (
    <section className="card p-5" data-testid="email-code">
      <h2 className="font-display text-xl font-bold">{l.emailTitle}</h2>
      <p className="mt-1 text-[15px] text-muted">{fill(text, { email })}</p>
      {!to ? (
        <button type="button" disabled={busy} onClick={send} className="btn btn-primary mt-4 w-full">{l.emailBtn}</button>
      ) : (
        <form onSubmit={use} className="mt-4 space-y-3">
          <p role="status" className="rounded-xl bg-emerald-50 p-3 text-[15px] text-emerald-900">{fill(l.codeSent, { email: to })}</p>
          <div>
            <label className="label" htmlFor="listing-code">{l.code}</label>
            <input id="listing-code" value={code} onChange={(e) => setCode(e.target.value)} required inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="input text-center font-mono text-xl tracking-[0.3em]" />
          </div>
          <button disabled={busy} className="btn btn-primary w-full">{button}</button>
          <button type="button" disabled={busy} onClick={send} className="btn w-full text-muted">{l.codeAgain}</button>
        </form>
      )}
      {err && <p role="alert" className="mt-3 text-[15px] text-red-700">{err}</p>}
    </section>
  );
}

export function ClaimFlow({ id, slug, signedIn, userName, email, telegram, pending }: {
  id: number; slug: string; signedIn: boolean; userName: string; email: string | null; telegram: boolean; pending: boolean;
}) {
  const { t, href } = useI18n();
  const l = t.listings;
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (!signedIn) return <QuickAccount title={l.accountTitle} lead={l.accountLead} telegram={telegram} next={href(`/claim/${slug}`)} onDone={() => router.refresh()} />;

  async function byCode(code: string) {
    const fd = new FormData();
    fd.set("code", code);
    const { ok, json } = await post(`/api/listings/${id}/claim`, fd);
    if (!ok) return json.error ?? l.admin.failed;
    window.location.href = href(`/dashboard?claimed=${id}`);
    return null;
  }
  async function ask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr("");
    const { ok, json } = await post(`/api/listings/${id}/claim`, new FormData(e.currentTarget));
    setBusy(false);
    if (ok) { router.refresh(); window.scrollTo({ top: 0 }); } else setErr(json.error ?? l.admin.failed);
  }

  return (
    <>
      {email && <EmailCode id={id} purpose="claim" email={email} text={l.emailText} button={l.codeBtn} onCode={byCode} />}
      {!pending && (
        <form onSubmit={ask} className="card space-y-3 p-5" data-testid="claim-review">
          <h2 className="font-display text-xl font-bold">{l.reviewTitle}</h2>
          <p className="text-[15px] text-muted">{l.reviewText}</p>
          <div><label className="label" htmlFor="cl-name">{l.yourName}</label><input id="cl-name" name="name" required minLength={2} defaultValue={userName} autoComplete="name" className="input" /></div>
          <div><label className="label" htmlFor="cl-role">{l.role}</label><input id="cl-role" name="role" placeholder={l.rolePh} className="input" /></div>
          <div><label className="label" htmlFor="cl-phone">{l.phone}</label><input id="cl-phone" name="phone" type="tel" required autoComplete="tel" className="input" /></div>
          <div><label className="label" htmlFor="cl-note">{l.note}</label><textarea id="cl-note" name="note" rows={3} placeholder={l.notePh} className="input" /></div>
          <div>
            <label className="label" htmlFor="cl-doc">{l.document}</label>
            <input id="cl-doc" name="document" type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full text-[15px] file:mr-3 file:cursor-pointer file:rounded-xl file:border file:border-line file:bg-white file:px-4 file:py-2.5 file:font-semibold hover:file:bg-brand-50" />
            <p className="mt-1 text-sm text-muted">{l.documentHint}</p>
          </div>
          {err && <p role="alert" className="text-[15px] text-red-700">{err}</p>}
          <button disabled={busy} className={`btn w-full ${email ? "btn-ghost" : "btn-primary"}`}>{l.send}</button>
        </form>
      )}
    </>
  );
}

export function RemoveFlow({ id, email }: { id: number; email: string | null }) {
  const { t, href } = useI18n();
  const l = t.listings;
  const [done, setDone] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function byCode(code: string) {
    const { ok, json } = await post(`/api/listings/${id}/remove`, JSON.stringify({ code }));
    if (!ok) return json.error ?? l.admin.failed;
    setDone(l.removed);
    return null;
  }
  async function ask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr("");
    const { ok, json } = await post(`/api/listings/${id}/remove`, JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))));
    setBusy(false);
    if (ok) setDone(l.removeSent); else setErr(json.error ?? l.admin.failed);
  }

  if (done)
    return (
      <div role="status" className="rounded-2xl bg-emerald-50 p-5 text-emerald-900" data-testid="remove-done">
        <p>{done}</p>
        <Link href={href("/brands")} className="mt-2 inline-block font-semibold underline underline-offset-4">{l.toDirectory}</Link>
      </div>
    );
  return (
    <div className="space-y-4">
      {email && <EmailCode id={id} purpose="remove" email={email} text={l.removeEmailText} button={l.removeCodeBtn} onCode={byCode} />}
      <form onSubmit={ask} className="card relative space-y-3 p-5" data-testid="remove-ask">
        <Honeypot />
        <h2 className="font-display text-xl font-bold">{l.removeAskTitle}</h2>
        <p className="text-[15px] text-muted">{l.removeAskText}</p>
        <div><label className="label" htmlFor="rm-contact">{l.contact}</label><input id="rm-contact" name="contact" required minLength={5} className="input" /></div>
        <div><label className="label" htmlFor="rm-reason">{l.reason}</label><textarea id="rm-reason" name="reason" rows={3} className="input" /></div>
        {err && <p role="alert" className="text-[15px] text-red-700">{err}</p>}
        <button disabled={busy} className={`btn w-full ${email ? "btn-ghost" : "btn-primary"}`}>{l.removeSend}</button>
      </form>
    </div>
  );
}
