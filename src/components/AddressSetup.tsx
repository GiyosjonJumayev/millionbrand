"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { CopyField } from "./CopyField";

type Rec = { type: string; name: string; value: string; state: "ok" | "missing" | "other" | null };
type Shown = { host: string; shown: string; status: "waiting" | "records" | "live" | "declined"; note: string; down: boolean; root: string; checked: string; records: Rec[] };

/** "mybrand.uz" or "mybrand.co.uz": the bought address itself, which many domain sellers can't point anywhere by CNAME. */
const bare = (h: string) => /^[^.]+\.([^.]+|(co|com|org|net|gov|edu|ac)\.[^.]{2})$/i.test(h);
const tidy = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");

export function AddressSetup({ brandId, price, live, offered, helper, paid, until, keepDays, address: a }: {
  brandId: number; price: string; live: boolean; offered: boolean; helper: boolean; paid: boolean; until: string; keepDays: number; address: Shown | null;
}) {
  const { t, lang } = useI18n();
  const g = t.address;
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [host, setHost] = useState("");
  const [asking, setAsking] = useState(false);
  const [form, setForm] = useState<"" | "www" | "bare">("");
  const [step, setStep] = useState<"" | "change" | "remove">("");

  async function send(what: string, url: string, method: string, body?: object) {
    setBusy(what); setErr("");
    const res = await fetch(url, { method, body: body && JSON.stringify(body) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { setErr(j?.error ?? t.page.failed); setBusy(""); return null; }
    return j;
  }
  const api = `/api/brands/${brandId}/address`;
  async function buy() {
    const j = await send("buy", `/api/brands/${brandId}/upgrades`, "POST", { kind: "address", lang });
    if (j) window.location.href = j.checkoutUrl;
  }
  async function act(what: string, method: string, body?: object) {
    if (await send(what, api, method, body)) { setBusy(""); setStep(""); setAsking(false); setHost(""); router.refresh(); }
  }

  const error = err && <p role="alert" className="mt-3 text-red-700">{err}</p>;
  const buyButton = (label: string, look = "btn-primary") => helper ? <p className="text-muted">{g.ownerBuys}</p>
    : <button type="button" className={`btn ${look} !whitespace-normal`} disabled={!!busy} onClick={buy} data-testid="address-buy">{busy === "buy" ? g.opening : fill(label, { price })}</button>;

  if (!paid && !a) return (
    <div className="mt-6">
      <ul className="space-y-2">{g.points.map((x) => <li key={x} className="flex gap-2"><span aria-hidden="true">✓</span>{x}</li>)}</ul>
      <p className="mt-5 rounded-xl bg-paper p-4 text-[15px]">{g.need}</p>
      <p className="mt-6 font-display text-3xl font-extrabold">{fill(g.price, { price })}</p>
      <div className="mt-3">{!live ? <p className="text-muted">{g.notLive}</p> : !offered ? <p className="text-muted" data-testid="address-full">{g.full}</p> : buyButton(g.buy)}</div>
      {error}
      <p className="mt-3 text-sm text-muted">{g.once} {g.refund}</p>
    </div>
  );

  const typed = tidy(host);
  const nameForm = (
    <form className="mt-6" onSubmit={(e) => {
      e.preventDefault();
      if (!asking && bare(typed)) { setAsking(true); setForm("www"); return; }
      act("name", "PUT", { host: asking && form === "www" ? `www.${typed}` : typed });
    }}>
      <label className="label" htmlFor="own-address">{g.nameTitle}</label>
      <input id="own-address" value={host} onChange={(e) => { setHost(e.target.value); setAsking(false); }} required maxLength={200} placeholder={g.namePh} className="input" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="own-address-hint" />
      <p id="own-address-hint" className="mt-1 text-sm text-muted">{g.nameHint}</p>
      {asking && (
        <fieldset className="mt-5" data-testid="address-form">
          <legend className="label">{g.which}</legend>
          <div className="space-y-2">
            {(["www", "bare"] as const).map((x) => (
              <label key={x} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${form === x ? "border-brand-600 bg-brand-50" : "border-line"}`}>
                <input type="radio" name="form" checked={form === x} onChange={() => setForm(x)} className="mt-1 h-5 w-5" />
                <span className="min-w-0"><span className="block break-all font-semibold">{x === "www" ? `www.${typed}` : typed}</span><span className="text-[15px] text-muted">{x === "www" ? `${g.recommended}. ${g.www}.` : `${g.bare}.`}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {error}
      <div className="mt-4 flex flex-wrap gap-2">
        <button disabled={!!busy} className="btn btn-primary" data-testid="address-next">{busy === "name" ? g.saving : g.next}</button>
        {step === "change" && <button type="button" className="btn btn-ghost" onClick={() => { setStep(""); setErr(""); }}>{g.keep}</button>}
      </div>
    </form>
  );

  const records = a && (
    <>
      <p className="mt-2 text-[15px]">{g.recordsText}</p>
      <ol className="mt-5 space-y-4">
        {a.records.map((r) => (
          <li key={r.type} className="card p-4" data-testid={`record-${r.type}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p><span className="text-muted">{g.type}:</span> <strong>{r.type}</strong></p>
              {r.state && <p className={`text-[15px] font-semibold ${r.state === "ok" ? "text-emerald-700" : "text-amber-800"}`} data-state={r.state}>{r.state === "ok" ? "✓ " : ""}{g.state[r.state]}</p>}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1.6fr]">
              <div><p className="mb-1 text-sm text-muted">{g.name}</p><CopyField id={`${r.type}-name`} label={`${r.type}, ${g.name}`} value={r.name} /></div>
              <div><p className="mb-1 text-sm text-muted">{g.value}</p><CopyField id={`${r.type}-value`} label={`${r.type}, ${g.value}`} value={r.value} /></div>
            </div>
          </li>
        ))}
      </ol>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-[15px] text-muted"><li>{g.oldRecords}</li><li>{g.proxy}</li></ul>
    </>
  );
  const checkNow = a && (
    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
      <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => act("check", "POST")} data-testid="address-check">{busy === "check" ? g.checking : g.check}</button>
      {a.checked && <span className="text-sm text-muted" suppressHydrationWarning>{fill(g.checkedAt, { ago: a.checked })}</span>}
    </div>
  );

  return (
    <div className="mt-6" data-status={a?.status ?? "none"}>
      {!paid && <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-950" data-testid="address-ended">{fill(g.ended, { date: until, days: keepDays })}</p>}
      {paid && (!a || a.status === "declined") && (
        <>
          {a && <div role="status" className="rounded-xl bg-amber-50 p-4 text-amber-950"><p className="font-semibold">{fill(g.declinedTitle, { host: a.shown })}</p><p className="text-[15px]">{fill(g.declinedText, { note: a.note })}</p></div>}
          {nameForm}
        </>
      )}
      {paid && a && step === "change" && nameForm}
      {paid && a && step !== "change" && (
        <>
          {a.status === "waiting" && <div role="status" className="rounded-xl bg-brand-50 p-5"><h2 className="break-words font-display text-2xl font-bold">{fill(g.waitTitle, { host: a.shown })}</h2><p className="mt-1">{g.waitText}</p></div>}
          {a.status === "records" && (
            <section>
              <h2 className="break-words font-display text-2xl font-bold">{fill(g.recordsTitle, { host: a.shown })}</h2>
              {records}
              {checkNow}
              <p className="mt-3 text-[15px]" role="status">{a.records.every((r) => r.state === "ok") ? g.almost : g.slow}</p>
            </section>
          )}
          {a.status === "live" && !a.down && (
            <section className="rounded-xl bg-emerald-50 p-5 text-emerald-950" role="status">
              <h2 className="font-display text-2xl font-bold">{g.liveTitle}</h2>
              <a href={`https://${a.host}`} target="_blank" rel="noopener" className="btn btn-primary mt-3 max-w-full !whitespace-normal break-all">{fill(g.open, { host: a.shown })}</a>
              {a.root && <p className="mt-4 text-[15px]">{fill(g.noWww, { root: a.root, host: a.shown })}</p>}
            </section>
          )}
          {a.status === "live" && a.down && (
            <section>
              <div role="alert" className="rounded-xl bg-amber-50 p-5 text-amber-950"><h2 className="font-display text-2xl font-bold">{g.downTitle}</h2><p className="mt-1">{g.downText}</p></div>
              {records}
              {checkNow}
            </section>
          )}
          {error}
          {a.status !== "declined" && (step === "remove" ? (
            <div className="mt-8 rounded-xl bg-paper p-4">
              <p>{fill(g.removeSure, { host: a.shown })}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-ghost !text-red-700" disabled={!!busy} onClick={() => act("remove", "DELETE")} data-testid="address-remove-yes">{g.removeYes}</button>
                <button type="button" className="btn btn-ghost" onClick={() => setStep("")}>{g.keep}</button>
              </div>
            </div>
          ) : (
            <div className="mt-8 flex flex-wrap gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => { setErr(""); setStep("change"); }} data-testid="address-change">{g.change}</button>
              <button type="button" className="btn text-muted" onClick={() => { setErr(""); setStep("remove"); }} data-testid="address-remove">{g.remove}</button>
            </div>
          ))}
        </>
      )}
      <div className="mt-8 border-t border-line pt-5">
        {paid && <p className="mb-3" data-testid="address-until">{fill(g.until, { date: until })}</p>}
        {live && a && a.status !== "declined" && buyButton(g.renew, paid ? "btn-ghost" : "btn-primary")}
        {!paid && error}
        <p className="mt-3 text-sm text-muted">{g.once}</p>
      </div>
    </div>
  );
}
