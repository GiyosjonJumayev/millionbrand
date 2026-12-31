"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { ASSISTANT_NOTES_MAX } from "@/lib/config";
import type { Missed } from "@/lib/assistant";
import { Switch } from "./builder/ui";
import { Talk, type Turn } from "./page/AssistantChat";

/** The owner's side of the AI assistant: on or off, what it should know, a place to try it, and what it couldn't answer. */
export function AssistantSettings({ brandId, name, on: wasOn, notes: saved, pro, live, missed, ideas }: { brandId: number; name: string; on: boolean; notes: string; pro: boolean; live: boolean; missed: Missed[]; ideas: string[] }) {
  const { t, lang, href } = useI18n();
  const g = t.assistant;
  const router = useRouter();
  const [on, setOn] = useState(wasOn);
  const [notes, setNotes] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const url = `/api/brands/${brandId}/assistant`;
  const send = async (method: string, body: object) => {
    const res = await fetch(url, { method, body: JSON.stringify(body) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    return { ok: !!res?.ok, j, error: (j?.error as string | undefined) ?? t.page.failed };
  };

  async function save(next = on) {
    setBusy(true); setMsg(null);
    const r = await send("PUT", { on: next, notes });
    setBusy(false);
    if (r.ok) { setNotes(r.j.notes); router.refresh(); } else setOn(wasOn);
    setMsg({ ok: r.ok, text: r.ok ? (next && !pro ? g.needPro : g.saved) : r.error });
  }

  const [turns, setTurns] = useState<Turn[]>([]);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState("");
  async function ask(q: string) {
    setErr(""); setAsking(true);
    const before = turns;
    setTurns([...before, { q, a: "" }]);
    const r = await send("POST", { text: q, notes, lang, history: before.map((x) => ({ q: x.q, a: x.a })) });
    setAsking(false);
    if (!r.ok) { setTurns(before); setErr(r.error); return; }
    setTurns([...before, { q, a: r.j.answer, kind: r.j.kind, next: r.j.next }]);
  }

  return (
    <div className="mt-6 space-y-10">
      <div>
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-paper p-5">
          <span><span className="block text-lg font-semibold">{g.on}</span><span className="text-muted">{g.onHint}</span></span>
          <Switch on={on} label={g.on} onChange={(v) => { if (busy) return; setOn(v); save(v); }} />
        </div>
        {!pro && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-950" data-testid="assistant-plan">{g.needProText} <Link href={href(`/dashboard/brand/${brandId}/site?tab=plan`)} className="font-semibold underline underline-offset-4">{t.booking.seePlans}</Link></p>}
        {pro && !live && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-950">{g.notLive}</p>}
      </div>

      {missed.length > 0 && (
        <section data-testid="assistant-missed">
          <h2 className="font-display text-2xl font-bold">{g.missed}</h2>
          <p className="mt-1 text-muted">{g.missedHint}</p>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {missed.map((m) => <Question key={m.id} m={m} send={send} done={(n) => { if (n !== undefined) setNotes(n); router.refresh(); }} />)}
          </ul>
        </section>
      )}

      <div className="grid items-start gap-10 lg:grid-cols-2">
        <section>
          <h2 className="font-display text-2xl font-bold">{g.know}</h2>
          <p className="mt-1 text-muted">{g.knowHint}</p>
          <label className="label mt-4" htmlFor="as-notes">{g.notes}</label>
          <textarea id="as-notes" className="input" rows={11} maxLength={ASSISTANT_NOTES_MAX} placeholder={g.notesPh} value={notes} onChange={(e) => { setMsg(null); setNotes(e.target.value); }} />
          <p className="mt-1 text-sm text-muted">{g.notesRule}</p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save()} data-testid="assistant-save">{busy ? g.saving : g.save}</button>
            {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-emerald-700" : "text-red-700"}>{msg.text}</p>}
          </div>
        </section>
        <section>
          <h2 className="font-display text-2xl font-bold">{g.tryTitle}</h2>
          <p className="mt-1 text-muted">{g.tryHint}</p>
          <div className="card mt-4 flex h-[440px] flex-col overflow-hidden" data-testid="assistant-try">
            <Talk turns={turns} busy={asking} err={err} hello={fill(g.hello, { name })} ideas={ideas} onAsk={ask} inputId="assistant-try-q"
              extra={(x) => (x.kind === "not_in_facts" ? <p className="text-[15px] text-muted">{g.tryMissing}</p> : null)} />
          </div>
        </section>
      </div>
    </div>
  );
}

type Send = (method: string, body: object) => Promise<{ ok: boolean; j: { notes?: string } | null; error: string }>;
/** A question the page had no answer to. The owner's answer goes into the notes. */
function Question({ m, send, done }: { m: Missed; send: Send; done: (notes?: string) => void }) {
  const { t } = useI18n();
  const g = t.assistant;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function go(body: object) {
    setBusy(true); setErr("");
    const r = await send("PATCH", { id: m.id, ...body });
    setBusy(false);
    if (r.ok) done(r.j?.notes); else setErr(r.error);
  }
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className="min-w-0 flex-1 basis-64 whitespace-pre-line text-[17px]">{m.body}</p>
        <span className="flex gap-4">
          {!open && <button type="button" className="min-h-11 font-semibold text-brand-600 hover:underline" onClick={() => setOpen(true)}>{g.answer}</button>}
          <button type="button" className="min-h-11 text-muted hover:underline" disabled={busy} onClick={() => go({})}>{g.skip}</button>
        </span>
      </div>
      {open && (
        <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); go({ answer: text }); }}>
          <textarea aria-label={g.yourAnswer} placeholder={g.yourAnswer} className="input min-w-0 flex-1 basis-64" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          <button className="btn btn-primary" disabled={busy || text.trim().length < 2}>{g.addAnswer}</button>
        </form>
      )}
      {err && <p role="alert" className="mt-2 text-[15px] text-red-700">{err}</p>}
    </li>
  );
}
