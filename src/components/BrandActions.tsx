"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { Honeypot } from "./Honeypot";
import { tapLead } from "./LeadLink";


/** Visit website, contact form and report form for a brand page. */
export function BrandActions({ brandId, name, website, email, phone, unclaimed }: { brandId: number; name: string; website: string; email: string; phone: string; unclaimed?: boolean }) {
  const { t } = useI18n();
  const b = t.brand;
  const [panel, setPanel] = useState<"none" | "contact" | "report">("none");
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>, url: string) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    const body = Object.fromEntries(new FormData(e.currentTarget));
    const res = await fetch(url, { method: "POST", body: JSON.stringify({ ...body, brandId }) });
    const json = await res.json();
    setBusy(false);
    if (res.ok) {
      e.currentTarget?.reset();
      setStatus({ ok: true, msg: url.includes("report") ? b.reported : fill(b.sent, { name }) });
    } else setStatus({ ok: false, msg: json.error });
  }

  return (
    <div>
      <div className="grid gap-2">
        {website && (
          <a href={website} target="_blank" rel="noopener noreferrer" onClick={() => tapLead(brandId, "website")} className="btn btn-primary w-full">
            {b.visit}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M7 17 17 7M8 7h9v9" /></svg>
          </a>
        )}
        {/* Nobody would read messages sent to an unclaimed starter page. */}
        {!unclaimed && <button className="btn btn-ghost w-full" onClick={() => { setPanel(panel === "contact" ? "none" : "contact"); setStatus(null); }} aria-expanded={panel === "contact"}>
          {b.contact}
        </button>}
        {phone && (
          <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} onClick={() => tapLead(brandId, "call")} data-testid="call" className="btn btn-ghost w-full">
            {fill(b.callBtn, { phone })}
          </a>
        )}
        {email && <p className="text-center text-sm text-muted">{email}</p>}
      </div>

      {panel === "contact" && (
        <form className="relative mt-4 space-y-3" onSubmit={(e) => submit(e, "/api/enquiries")}>
          <Honeypot />
          <div><label className="label" htmlFor="enq-name">{b.yourName}</label><input id="enq-name" name="name" required className="input" /></div>
          <div><label className="label" htmlFor="enq-email">{b.yourEmail}</label><input id="enq-email" name="email" type="email" required className="input" /></div>
          <div><label className="label" htmlFor="enq-phone">{b.yourPhone}</label><input id="enq-phone" name="phone" type="tel" autoComplete="tel" className="input" /></div>
          <div><label className="label" htmlFor="enq-msg">{b.message}</label><textarea id="enq-msg" name="message" required rows={4} className="input" /></div>
          <button disabled={busy} className="btn btn-primary w-full">{busy ? b.sending : b.send}</button>
        </form>
      )}

      {status && <p role="status" className={`mt-3 text-[15px] ${status.ok ? "text-emerald-700" : "text-red-700"}`}>{status.msg}</p>}

      <button className="mt-4 text-sm text-muted underline-offset-2 hover:underline" onClick={() => { setPanel(panel === "report" ? "none" : "report"); setStatus(null); }}>
        {b.report}
      </button>
      {panel === "report" && (
        <form className="relative mt-3 space-y-3" onSubmit={(e) => submit(e, "/api/reports")}>
          <Honeypot />
          <div>
            <label className="label" htmlFor="rep-reason">{b.reportWhat}</label>
            <select id="rep-reason" name="reason" className="input" defaultValue="fake">
              <option value="fake">{b.reasons.fake}</option>
              <option value="misleading">{b.reasons.misleading}</option>
              <option value="prohibited">{b.reasons.prohibited}</option>
              <option value="trademark">{b.reasons.trademark}</option>
              <option value="other">{b.reasons.other}</option>
            </select>
          </div>
          <div><label className="label" htmlFor="rep-details">{b.details}</label><textarea id="rep-details" name="details" rows={3} className="input" /></div>
          <button disabled={busy} className="btn btn-ghost w-full">{b.sendReport}</button>
        </form>
      )}
    </div>
  );
}
