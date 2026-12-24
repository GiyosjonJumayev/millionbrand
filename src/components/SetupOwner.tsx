"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,application/pdf";

async function send(url: string, form: FormData) {
  const res = await fetch(url, { method: "POST", body: form }).catch(() => null);
  const j = (await res?.json().catch(() => null)) as { error?: string; checkoutUrl?: string } | null;
  return { ok: !!res?.ok, error: j?.error, checkoutUrl: j?.checkoutUrl };
}

function Files({ id, count, onChange }: { id: string; count: number; onChange: (n: number) => void }) {
  const { t } = useI18n();
  const g = t.setup;
  return (
    <div>
      <label className="btn btn-ghost cursor-pointer focus-within:outline focus-within:outline-3 focus-within:outline-brand-500" htmlFor={id}>
        {count ? fill(g.filesN, { n: count }) : g.addFiles}
        <input id={id} name="files" type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => onChange(e.target.files?.length ?? 0)} />
      </label>
    </div>
  );
}

/** The owner's request: what they do, how to reach them, photos, and paying or asking for it free. */
export function SetupAsk({ brandId, price, free, phone }: { brandId: number; price: string | null; free: boolean; phone: string }) {
  const { t, lang } = useI18n();
  const g = t.setup;
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [n, setN] = useState(0);
  return (
    <form className="card mt-8 space-y-5 p-5 sm:p-6" data-testid="setup-form" onSubmit={async (e) => {
      e.preventDefault();
      const kind = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "free" ? "free" : "pay";
      const form = new FormData(e.currentTarget);
      form.set("lang", lang);
      form.set("free", kind === "free" ? "1" : "0");
      setBusy(kind); setErr("");
      const r = await send(`/api/brands/${brandId}/setup`, form);
      if (r.checkoutUrl) { window.location.href = r.checkoutUrl; return; }
      setBusy("");
      if (r.ok) router.refresh(); else setErr(r.error ?? t.page.failed);
    }}>
      <h2 className="font-display text-2xl font-bold">{g.formTitle}</h2>
      <div>
        <label className="label" htmlFor="su-note">{g.note}</label>
        <textarea id="su-note" name="note" required minLength={10} maxLength={3000} className="input min-h-40" placeholder={g.notePh} aria-describedby="su-note-hint" />
        <p id="su-note-hint" className="mt-1 text-sm text-muted">{g.noteHint}</p>
      </div>
      <div>
        <label className="label" htmlFor="su-contact">{g.contact}</label>
        <input id="su-contact" name="contact" required minLength={5} maxLength={160} defaultValue={phone} className="input" placeholder="+998 90 123 45 67" />
      </div>
      <div>
        <p className="label">{g.files}</p>
        <Files id="su-files" count={n} onChange={setN} />
        <p className="mt-1 text-sm text-muted">{g.filesHint}</p>
      </div>
      {err && <p role="alert" className="text-red-700">{err}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" value="pay" disabled={!!busy} className="btn btn-primary" data-testid="setup-order">{busy === "pay" ? g.sending : price ? fill(g.order, { price }) : g.send}</button>
        {price && free && <button type="submit" value="free" disabled={!!busy} className="btn btn-ghost" data-testid="setup-free">{busy === "free" ? g.sending : g.askFree}</button>}
      </div>
      {price && free && <p className="text-sm text-muted">{g.freeNote}</p>}
    </form>
  );
}

/** What the owner can do with an open request. */
export function SetupReply({ id, status, price, paid }: { id: number; status: "asked" | "unpaid" | "todo" | "working" | "ready"; price: string | null; paid: boolean }) {
  const { t, lang } = useI18n();
  const g = t.setup;
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [n, setN] = useState(0);
  const [sure, setSure] = useState(false);
  async function act(action: string, form = new FormData()) {
    form.set("action", action); form.set("lang", lang);
    setBusy(action); setErr("");
    const r = await send(`/api/setups/${id}`, form);
    if (r.checkoutUrl) { window.location.href = r.checkoutUrl; return false; }
    setBusy("");
    if (!r.ok) { setErr(r.error ?? t.page.failed); return false; }
    router.refresh();
    return true;
  }
  const ready = status === "ready";
  const writes = ready ? "changes" : "message";
  return (
    <div className="space-y-5">
      {ready && <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => act("approve")} data-testid="setup-approve">{busy === "approve" ? g.sending : g.approve}</button>}
      {(status === "unpaid" || status === "asked") && (
        <button type="button" className={`btn ${status === "unpaid" ? "btn-primary" : "btn-ghost"}`} disabled={!!busy} onClick={() => act("pay")} data-testid="setup-pay">{busy === "pay" ? g.sending : price ? fill(status === "asked" ? g.payInstead : g.order, { price }) : g.send}</button>
      )}
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await act(writes, new FormData(form))) { form.reset(); setN(0); }
      }}>
        <label className="label" htmlFor="su-text">{ready ? g.changesLabel : g.messageLabel}</label>
        <textarea id="su-text" name="text" maxLength={2000} required={ready || n === 0} className="input min-h-24" />
        <div className="flex flex-wrap gap-3">
          <Files id="su-more" count={n} onChange={setN} />
          <button className="btn btn-ghost" disabled={!!busy} data-testid="setup-send">{busy === writes ? g.sending : ready ? g.askChanges : g.sendMessage}</button>
        </div>
      </form>
      {err && <p role="alert" className="text-red-700">{err}</p>}
      {!paid && (status === "asked" || status === "unpaid" || status === "todo") && (
        <button type="button" className="font-semibold text-red-700 hover:underline" disabled={!!busy} onClick={() => (sure ? act("withdraw") : setSure(true))} data-testid="setup-withdraw">{sure ? g.withdrawSure : g.withdraw}</button>
      )}
    </div>
  );
}
