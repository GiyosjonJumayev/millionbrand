"use client";

import { useState } from "react";

const send = (ids: number[], type: string) =>
  fetch("/api/track", { method: "POST", body: JSON.stringify({ ids, type }), keepalive: true }).catch(() => {});

/** Visit website, contact form and report form for a brand page. */
export function BrandActions({ brandId, name, website, email, phone }: { brandId: number; name: string; website: string; email: string; phone: string }) {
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
      setStatus({ ok: true, msg: url.includes("report") ? "Thanks. Our team will review this brand." : `Your message was sent to ${name}.` });
    } else setStatus({ ok: false, msg: json.error });
  }

  return (
    <div>
      <div className="grid gap-2">
        {website && (
          <a href={website} target="_blank" rel="noopener noreferrer" onClick={() => send([brandId], "website_click")} className="btn btn-primary w-full">
            Visit website
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M7 17 17 7M8 7h9v9" /></svg>
          </a>
        )}
        <button className="btn btn-ghost w-full" onClick={() => { setPanel(panel === "contact" ? "none" : "contact"); setStatus(null); }} aria-expanded={panel === "contact"}>
          Contact business
        </button>
        {(email || phone) && (
          <p className="text-center text-sm text-muted">{[phone, email].filter(Boolean).join(" · ")}</p>
        )}
      </div>

      {panel === "contact" && (
        <form className="mt-4 space-y-3" onSubmit={(e) => submit(e, "/api/enquiries")}>
          <div><label className="label" htmlFor="enq-name">Your name</label><input id="enq-name" name="name" required className="input" /></div>
          <div><label className="label" htmlFor="enq-email">Your email</label><input id="enq-email" name="email" type="email" required className="input" /></div>
          <div><label className="label" htmlFor="enq-msg">Message</label><textarea id="enq-msg" name="message" required rows={4} className="input" /></div>
          <button disabled={busy} className="btn btn-primary w-full">{busy ? "Sending…" : "Send message"}</button>
        </form>
      )}

      {status && <p role="status" className={`mt-3 text-[15px] ${status.ok ? "text-emerald-700" : "text-red-700"}`}>{status.msg}</p>}

      <button className="mt-4 text-sm text-muted underline-offset-2 hover:underline" onClick={() => { setPanel(panel === "report" ? "none" : "report"); setStatus(null); }}>
        Report this brand
      </button>
      {panel === "report" && (
        <form className="mt-3 space-y-3" onSubmit={(e) => submit(e, "/api/reports")}>
          <div>
            <label className="label" htmlFor="rep-reason">What&apos;s wrong?</label>
            <select id="rep-reason" name="reason" className="input" defaultValue="fake">
              <option value="fake">Fake or impersonating business</option>
              <option value="misleading">Misleading claims</option>
              <option value="prohibited">Prohibited product or service</option>
              <option value="trademark">Uses a logo they don&apos;t own</option>
              <option value="other">Something else</option>
            </select>
          </div>
          <div><label className="label" htmlFor="rep-details">Details (optional)</label><textarea id="rep-details" name="details" rows={3} className="input" /></div>
          <button disabled={busy} className="btn btn-ghost w-full">Send report</button>
        </form>
      )}
    </div>
  );
}
