"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import type { Party } from "@/lib/bank";

async function send(url: string, method: string, body?: object): Promise<{ error?: string; needsRefund?: boolean } | null> {
  const res = await fetch(url, { method, body: body && JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => null);
  return res?.ok ? j : { error: j?.error ?? "" };
}

/** The company's details for the invoice and contract. */
export function CompanyForm({ orderId, start, saved }: { orderId: number; start: Partial<Party>; saved?: () => void }) {
  const { t, href } = useI18n();
  const b = t.bank;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const field = (k: keyof Party, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <div>
      <label className="label" htmlFor={`co-${k}`}>{label}</label>
      <input id={`co-${k}`} name={k} defaultValue={start[k] ?? ""} className="input" aria-describedby={hint ? `co-${k}-hint` : undefined} {...extra} />
      {hint && <p id={`co-${k}-hint`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr("");
      const r = await send(`/api/orders/${orderId}/invoice`, "POST", Object.fromEntries(new FormData(e.currentTarget)));
      if (r && r.error !== undefined) { setErr(r.error || t.page.failed); setBusy(false); return; }
      if (saved) { setBusy(false); saved(); router.refresh(); } else router.push(href(`/invoice/${orderId}`));
    }}>
      <p className="text-[15px] text-muted">{b.formLead}</p>
      {field("name", b.name, { required: true, maxLength: 200, placeholder: b.namePh, autoComplete: "organization" })}
      {field("inn", b.inn, { required: true, inputMode: "numeric", maxLength: 20 }, b.innHint)}
      {field("address", b.address, { required: true, maxLength: 300, autoComplete: "street-address" })}
      {field("director", b.director, { required: true, maxLength: 200 })}
      {field("phone", b.phone, { type: "tel", maxLength: 40, autoComplete: "tel" })}
      <fieldset className="space-y-4 rounded-xl border border-line p-4">
        <legend className="px-1 text-sm font-semibold">{b.optional}</legend>
        <p className="text-sm text-muted">{b.optionalHint}</p>
        {field("bank", b.bankName, { maxLength: 200 })}
        {field("account", b.account, { inputMode: "numeric", maxLength: 30 })}
        {field("mfo", b.mfo, { inputMode: "numeric", maxLength: 8 })}
      </fieldset>
      {err && <p role="alert" className="text-[15px] text-red-700">{err}</p>}
      <button disabled={busy} className="btn btn-primary w-full">{busy ? b.busy : saved ? b.save : b.make}</button>
    </form>
  );
}

/** One more way to pay at checkout, opening into the company form. */
export function BankOption({ orderId, start, amount, sub }: { orderId: number; start: Partial<Party>; amount: string; sub: string }) {
  const { t } = useI18n();
  return (
    <details className="rounded-2xl border border-line bg-white open:border-brand-500" data-testid="bank-option">
      <summary className="flex cursor-pointer list-none items-center gap-4 rounded-2xl p-4 hover:bg-brand-50 [&::-webkit-details-marker]:hidden">
        <span className="grid h-11 w-16 shrink-0 place-items-center rounded-lg bg-emerald-700 text-white">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 9l9-5 9 5M4 20h16M6 10v7M10 10v7M14 10v7M18 10v7" /></svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{t.bank.optTitle}</span>
          <span className="block text-sm text-muted">{sub}</span>
        </span>
        <span className="hidden font-display text-lg font-bold sm:block">{amount} {t.pay.som}</span>
      </summary>
      <div className="border-t border-line p-4"><CompanyForm orderId={orderId} start={start} /></div>
    </details>
  );
}

/** What the buyer can still do while we wait for the money. Leaving asks once more, because money may be on its way. */
export function InvoiceActions({ orderId, start }: { orderId: number; start: Partial<Party> }) {
  const { t, href } = useI18n();
  const b = t.bank;
  const router = useRouter();
  const [open, setOpen] = useState<"" | "edit" | "other" | "cancel">("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function leave() {
    setBusy(true); setErr("");
    const r = await send(open === "other" ? `/api/orders/${orderId}/invoice` : `/api/orders/${orderId}`, "DELETE");
    setBusy(false);
    if (r && r.error !== undefined) { setErr(r.error || t.page.failed); return; }
    if (open === "cancel") router.push(href("/dashboard"));
    setOpen("");
    router.refresh();
  }
  if (open === "edit") return (
    <div className="mt-4 rounded-2xl border border-line p-4">
      <CompanyForm orderId={orderId} start={start} saved={() => setOpen("")} />
      <button type="button" className="btn mt-2 w-full text-muted" onClick={() => setOpen("")}>{b.back}</button>
    </div>
  );
  if (open) return (
    <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-amber-950">
      <p className="text-[15px]">{open === "other" ? b.otherWaySure : b.cancelSure}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} className="btn btn-ghost !text-red-700" onClick={leave} data-testid="invoice-leave">{open === "other" ? b.otherWayYes : b.cancelYes}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen("")}>{b.back}</button>
      </div>
      {err && <p role="alert" className="mt-2 text-[15px] text-red-700">{err}</p>}
    </div>
  );
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className="btn btn-ghost" onClick={() => setOpen("edit")} data-testid="invoice-edit">{b.change}</button>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen("other")} data-testid="invoice-other">{b.otherWay}</button>
      <button type="button" className="btn text-muted" onClick={() => setOpen("cancel")} data-testid="invoice-cancel">{b.cancel}</button>
    </div>
  );
}

/** Admin: the money arrived, more time, or cancel. */
export function TransferActions({ orderId, amount, today, from, open }: { orderId: number; amount: string; today: string; from: string; open: boolean }) {
  const { t } = useI18n();
  const b = t.bank;
  const router = useRouter();
  const [step, setStep] = useState<"" | "paid" | "cancel">("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function act(action: string, body: object = {}) {
    setBusy(true); setMsg("");
    const r = await send(`/api/admin/transfers/${orderId}`, "POST", { action, ...body });
    setBusy(false);
    if (r && r.error !== undefined) { setMsg(r.error || t.page.failed); return; }
    setStep("");
    if (r?.needsRefund) setMsg(b.needsRefund);
    router.refresh();
  }
  const note = msg && <p role="alert" className="mt-2 text-[15px] text-red-700">{msg}</p>;
  if (step === "paid") return (
    <form className="mt-3 rounded-xl bg-paper p-4" onSubmit={(e) => { e.preventDefault(); act("paid", Object.fromEntries(new FormData(e.currentTarget))); }}>
      <p className="text-[15px]">{b.checkAmount}</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor={`tr-day-${orderId}`}>{b.arrivedOn}</label><input id={`tr-day-${orderId}`} name="paidOn" type="date" required defaultValue={today} min={from} max={today} className="input w-44" /></div>
        <div><label className="label" htmlFor={`tr-doc-${orderId}`}>{b.docNo}</label><input id={`tr-doc-${orderId}`} name="docNo" maxLength={40} className="input" /></div>
        <button disabled={busy} className="btn btn-primary" data-testid="transfer-confirm">{b.confirmPaid.replace("{amount}", amount)}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setStep("")}>{b.back}</button>
      </div>
      {note}
    </form>
  );
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {step === "cancel" ? (
          <>
            <button type="button" disabled={busy} className="btn btn-ghost !text-red-700" onClick={() => act("cancel")} data-testid="transfer-cancel-yes">{b.adminCancelYes}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setStep("")}>{b.back}</button>
          </>
        ) : (
          <>
            <button type="button" className={`btn ${open ? "btn-primary" : "btn-ghost"}`} onClick={() => setStep("paid")} data-testid="transfer-paid">{b.markPaid}</button>
            {open && <button type="button" disabled={busy} className="btn btn-ghost" onClick={() => act("extend")} data-testid="transfer-extend">{b.extend}</button>}
            {open && <button type="button" className="btn btn-ghost !text-red-700" onClick={() => setStep("cancel")} data-testid="transfer-cancel">{b.adminCancel}</button>}
          </>
        )}
      </div>
      {note}
    </div>
  );
}
