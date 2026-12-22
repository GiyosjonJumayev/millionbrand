"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

type Draft = { name: string; category: string; city: string; tagline: string; description: string; main_lang: string };

/** "Write it for me": the owner types a few facts and the helper drafts a tagline and an about text. */
export function AiWrite({ draft, onUse }: { draft: Draft; onUse: (tagline: string, description: string) => void }) {
  const { t } = useI18n();
  const a = t.assist;
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<{ tagline: string; description: string } | null>(null);

  async function write() {
    setBusy(true); setErr(""); setOut(null);
    const res = await fetch("/api/ai/write", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...draft, lang: draft.main_lang, notes }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) setErr(j.error ?? a.failed);
    else setOut(j);
  }

  if (!open) {
    return (
      <button type="button" data-testid="ai-write-open" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline" onClick={() => setOpen(true)}>
        <span aria-hidden>✨</span> {a.writeOpen}
      </button>
    );
  }
  return (
    <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50 p-4" data-testid="ai-write">
      <label className="label" htmlFor="ai-notes">{a.notesLabel}</label>
      <textarea id="ai-notes" rows={3} maxLength={1500} className="input bg-white" value={notes} placeholder={a.notesPh} onChange={(e) => setNotes(e.target.value)} />
      <p className="mt-1 text-sm text-muted">{a.notesHint}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" data-testid="ai-write-go" className="btn btn-primary !min-h-10" disabled={busy} onClick={write}>{busy ? a.writing : out ? a.again : a.write}</button>
        <button type="button" className="text-sm font-semibold text-muted hover:underline" onClick={() => { setOpen(false); setOut(null); setErr(""); }}>{a.close}</button>
      </div>
      {err && <p role="alert" className="mt-3 text-sm text-red-700">{err}</p>}
      {out && (
        <div className="mt-4 rounded-xl bg-white p-4" data-testid="ai-write-result">
          <p className="font-semibold">{out.tagline}</p>
          <p className="mt-2 whitespace-pre-line text-[15px] text-ink/85">{out.description}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" data-testid="ai-write-use" className="btn btn-primary !min-h-10" onClick={() => { onUse(out.tagline, out.description); setOpen(false); setOut(null); }}>{a.use}</button>
            <span className="text-sm text-muted">{a.useHint}</span>
          </div>
        </div>
      )}
    </div>
  );
}

type Advice = {
  verdict: "good" | "ok" | "poor"; summary: string; tips: string[]; min_side: number;
  ratio: number; shape: "square" | "wide" | "tall"; sizes: { w: number; h: number }[]; current?: { w: number; h: number };
};

/** "Check my logo": how the logo will read on the wall and which block shapes fit it. */
export function LogoCheck({ brandId, file, size, onSize }: { brandId?: number; file?: File | null; size?: { w: number; h: number }; onSize?: (s: { w: number; h: number }) => void }) {
  const { t, lang } = useI18n();
  const a = t.assist;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [adv, setAdv] = useState<Advice | null>(null);
  if (!file && !brandId) return null;

  async function check() {
    setBusy(true); setErr(""); setAdv(null);
    const fd = new FormData();
    if (file) fd.set("logo", file); else fd.set("brandId", String(brandId));
    if (size) { fd.set("w", String(size.w)); fd.set("h", String(size.h)); }
    fd.set("lang", lang);
    const res = await fetch("/api/ai/logo", { method: "POST", body: fd }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) setErr(j.error ?? a.failed);
    else setAdv(j);
  }

  const tone = adv?.verdict === "good" ? "bg-emerald-50 text-emerald-800" : adv?.verdict === "ok" ? "bg-sun/30 text-ink" : "bg-red-50 text-red-800";
  const small = adv?.current && Math.min(adv.current.w, adv.current.h) < adv.min_side;
  return (
    <div className="mt-3" data-testid="logo-check">
      <button type="button" data-testid="logo-check-go" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline disabled:opacity-60" disabled={busy} onClick={check}>
        <span aria-hidden>✨</span> {busy ? a.checking : a.checkLogo}
      </button>
      {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
      {adv && (
        <div className="mt-3 max-w-2xl rounded-xl border border-line bg-white p-4 text-[15px] text-ink" data-testid="logo-advice">
          <span className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold ${tone}`} data-testid="logo-verdict">{a.verdict[adv.verdict]}</span>
          <p className="mt-2">{adv.summary}</p>
          {adv.tips.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-ink/85">{adv.tips.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          <p className="mt-3 text-sm text-muted">{fill(a.minSide, { n: adv.min_side })}</p>
          {small && <p className="mt-1 text-sm font-semibold text-red-700" data-testid="logo-too-small">{fill(a.tooSmall, { w: adv.current!.w, h: adv.current!.h })}</p>}
          <p className="mt-3 text-sm font-semibold">{a.shapes[adv.shape]}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {adv.sizes.map((s) => onSize ? (
              <button key={`${s.w}x${s.h}`} type="button" data-testid="logo-size" className="rounded-full border border-line px-3 py-1 text-sm font-semibold hover:border-brand-500" onClick={() => onSize(s)}>
                {fill(a.sizeChip, { w: s.w, h: s.h, n: s.w * s.h })}
              </button>
            ) : (
              <span key={`${s.w}x${s.h}`} data-testid="logo-size" className="rounded-full bg-paper px-3 py-1 text-sm">{fill(a.sizeChip, { w: s.w, h: s.h, n: s.w * s.h })}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
