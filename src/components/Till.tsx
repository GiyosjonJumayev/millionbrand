"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill, parseTime } from "@/i18n/config";
import { clock, localAt } from "@/lib/bookingRules";
import { cleanCode, showCode, showDate, type TillCoupon } from "@/lib/couponRules";
import { formatPrice } from "@/lib/price";
import { QrCamera } from "./QrCamera";

/** The shop's coupon screen: camera or typed code, what the coupon is, and one button to mark it as used. */
export function Till({ tillKey, currency, tz, today: start, first }: { tillKey: string; currency: string; tz: string; today: number; first: string | null }) {
  const { t, lang } = useI18n();
  const g = t.coupons;
  const [camera, setCamera] = useState(false);
  const [noCamera, setNoCamera] = useState(false);
  const [code, setCode] = useState("");
  const [c, setC] = useState<TillCoupon | null>(null);
  const [just, setJust] = useState<"" | "done" | "undone">("");
  const [bill, setBill] = useState("");
  const [today, setToday] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const result = useRef<HTMLHeadingElement>(null);

  const call = useCallback(async (body: Record<string, unknown>, quiet = false): Promise<TillCoupon | null> => {
    setBusy(true);
    if (!quiet) setError("");
    const res = await fetch(`/api/till/${tillKey}`, { method: "POST", body: JSON.stringify(body) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok || !j) { if (!quiet) setError(j?.error ?? g.failed); return null; }
    if (j.coupon) { setC(j.coupon); setToday(j.today); }
    return j.coupon ?? null;
  }, [tillKey, g.failed]);

  const check = useCallback(async (raw: string) => {
    setCamera(false); setJust(""); setBill(""); setC(null);
    await call({ action: "check", code: raw });
  }, [call]);

  // Remembers the shop on this phone; a coupon scanned with the phone's own camera arrives here as `first`.
  useEffect(() => {
    void (async () => { await call({ action: "open" }, true); if (first) await check(first); })();
  }, [call, check, first]);
  useEffect(() => { if (c) result.current?.focus(); }, [c, just]);

  async function use() { 
    if (await call({ action: "use", code: c!.code, amount: bill })) setJust("done");
    // Another phone may have been faster: show how the coupon is now, and keep the message.
    else await call({ action: "check", code: c!.code }, true);
  }
  async function undo() { if (await call({ action: "undo", code: c!.code })) setJust("undone"); }
  const next = () => { setC(null); setCode(""); setBill(""); setJust(""); setError(""); };
  const onCamera = () => { next(); setNoCamera(false); setCamera(true); };
  const found = useCallback((text: string) => { if (!cleanCode(text)) return false; void check(text); return true; }, [check]);
  const failed = useCallback(() => { setCamera(false); setNoCamera(true); }, []);

  const usedAt = c?.usedAt ? localAt(parseTime(c.usedAt), tz) : null;
  const good = c?.state === "ok";
  const title = !c ? "" : just === "done" ? g.done : good ? g.ok : c.state === "used" ? g.already : g.ranOut;
  return (
    <div className="mt-5">
      {!c && (
        <>
          <p className="text-muted">{g.tillLead}</p>
          {camera ? (
            <div className="mt-4">
              <QrCamera onText={found} onFail={failed} label={g.aim} />
              <p className="mt-3 text-center text-[15px]">{g.aim}</p>
              <button type="button" className="btn btn-ghost mt-3 w-full" onClick={() => setCamera(false)}>{g.stop}</button>
            </div>
          ) : <button type="button" className="btn btn-primary mt-4 !min-h-16 w-full text-lg" onClick={onCamera} data-testid="till-scan">{g.scan}</button>}
          {noCamera && <p role="alert" className="mt-3 rounded-xl bg-sun/30 p-3 text-[15px]">{g.noCamera}</p>}
          <form className="mt-6 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void check(code); }}>
            <div className="min-w-0 flex-1">
              <label className="label" htmlFor="till-code">{g.type}</label>
              <input id="till-code" className="input font-mono uppercase" placeholder="ABCD-EFGH" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={120} required value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <button className="btn btn-ghost" disabled={busy}>{g.check}</button>
          </form>
        </>
      )}
      {c && (
        <section className="card overflow-hidden" data-testid="till-result" data-state={just || c.state}>
          <h2 ref={result} tabIndex={-1} className={`p-4 font-display text-2xl font-extrabold outline-none ${good || just === "done" ? "bg-emerald-700 text-white" : "bg-red-700 text-white"}`}>{title}</h2>
          <div className="p-4">
            {just === "undone" && <p role="status" className="mb-3 font-semibold text-emerald-700">{g.undone}</p>}
            <p className="break-words text-xl font-bold">{c.title}</p>
            {c.details && <p className="mt-1 whitespace-pre-line break-words text-ink/80">{c.details}</p>}
            <p className="mt-2 text-muted"><span className="font-mono">{showCode(c.code)}</span>{good && ` · ${fill(g.until, { date: showDate(c.until) })}`}</p>
            {usedAt && just !== "done" && <p className="mt-2 font-semibold">{fill(g.usedOn, { date: `${showDate(usedAt.date)}, ${clock(usedAt.min)}` })}</p>}
            {c.state === "expired" && <p className="mt-2 font-semibold">{fill(g.ranOutOn, { date: showDate(c.until) })}</p>}
            {just === "done" && c.amount != null && <p className="mt-2 font-semibold">{formatPrice(c.amount, currency, lang)}</p>}
            {good && (
              <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void use(); }}>
                <label className="label" htmlFor="till-bill">{fill(g.bill, { currency })}</label>
                <input id="till-bill" className="input" inputMode="numeric" maxLength={14} autoComplete="off" value={bill} onChange={(e) => setBill(e.target.value)} aria-describedby="till-bill-hint" />
                <p id="till-bill-hint" className="mt-1 text-sm text-muted">{g.billHint}</p>
                <button className="btn btn-primary mt-4 !min-h-14 w-full text-lg" disabled={busy} data-testid="till-use">{g.use}</button>
              </form>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={`btn flex-1 ${good ? "btn-ghost" : "btn-primary"}`} onClick={next} data-testid="till-next">{g.next}</button>
              {just === "done" && <button type="button" className="btn btn-ghost" disabled={busy} onClick={undo} data-testid="till-undo">{g.undo}</button>}
            </div>
          </div>
        </section>
      )}
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700" data-testid="till-error">{error}</p>}
      <p className="mt-6 font-semibold" data-testid="till-today">{fill(g.today, { n: today })}</p>
      <p className="mt-1 text-sm text-muted">{g.home}</p>
    </div>
  );
}
