"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { ASSISTANT_QUESTION_MAX } from "@/lib/config";
import { tapLead } from "../LeadLink";
import { ideasFor, type Has } from "./ideas";
import { openContact } from "./PageButtons";

export type Step = "none" | "message" | "call" | "order" | "book";
/** One question and what came back. `a` is empty while the answer is being written. */
export type Turn = { q: string; a: string; kind?: string; next?: Step };

const Dots = ({ label }: { label: string }) => (
  <span role="status" aria-label={label} className="flex h-6 items-center gap-1.5">
    {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-pulse rounded-full bg-current opacity-60" style={{ animationDelay: `${i * 200}ms` }} />)}
  </span>
);

/** The conversation and the field to write in. The page and the owner's test use the same one. */
export function Talk({ turns, busy, err, hello, ideas, onAsk, extra, inputId }: {
  turns: Turn[]; busy: boolean; err: string; hello: string; ideas: string[]; onAsk: (q: string) => void; extra?: (x: Turn, last: boolean) => React.ReactNode; inputId: string;
}) {
  const { t } = useI18n();
  const g = t.assistant;
  const [text, setText] = useState("");
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [turns, busy, err]);
  // A question that failed goes back into the field, so nothing has to be typed twice.
  const [asked, setAsked] = useState("");
  useEffect(() => { if (err && asked) { setText((x) => x || asked); setAsked(""); } }, [err, asked]);

  function send(q: string) {
    const s = q.trim();
    if (!s || busy) return;
    setText(""); setAsked(s);
    onAsk(s);
  }

  const theirs = "mr-6 w-fit max-w-full whitespace-pre-line rounded-2xl rounded-bl-md bg-paper px-4 py-2.5";
  return (
    <>
      <div ref={log} role="log" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4 text-[16px] leading-relaxed" data-testid="assistant-log">
        <p className={theirs}>{hello}</p>
        {!turns.length && (
          <div className="flex flex-wrap gap-2">
            {ideas.map((x) => <button key={x} type="button" className="min-h-11 rounded-full border border-brand-200 px-4 py-1.5 text-left text-[15px] font-semibold text-brand-700 hover:bg-brand-50" onClick={() => send(x)}>{x}</button>)}
          </div>
        )}
        {turns.map((x, i) => (
          <div key={i} className="space-y-3">
            <p className="ml-auto w-fit max-w-[calc(100%-2.5rem)] whitespace-pre-line rounded-2xl rounded-br-md bg-[var(--accent,var(--color-brand-600))] px-4 py-2.5 text-[var(--on-accent,#fff)]">{x.q}</p>
            <div className={theirs} data-testid="assistant-answer">{x.a || <Dots label={g.typing} />}</div>
            {x.a && extra?.(x, i === turns.length - 1)}
          </div>
        ))}
        {err && <p role="alert" className="text-[15px] text-red-700">{err}</p>}
      </div>
      <form className="flex items-end gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <label className="sr-only" htmlFor={inputId}>{g.yourQuestion}</label>
        <textarea id={inputId} rows={1} className="input max-h-32 resize-none [field-sizing:content]" maxLength={ASSISTANT_QUESTION_MAX} placeholder={g.yourQuestion} value={text}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
        <button className="btn btn-primary !px-4" disabled={busy || !text.trim()} data-testid="assistant-send">{g.send}</button>
      </form>
    </>
  );
}

/** "Ask a question" on a brand's page: a button in the corner that opens the assistant. */
export function AssistantChat({ brandId, name, raised, has, steps }: { brandId: number; name: string; raised: boolean; has: Has; steps: { call: string; order: string; book: string } }) {
  const { t, lang } = useI18n();
  const g = t.assistant;
  const dlg = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const chat = useRef("");
  const key = `mb-chat-${brandId}`;

  // The chat stays while the visitor looks around, and goes when the tab is closed.
  useEffect(() => {
    try { const s = JSON.parse(sessionStorage.getItem(key) ?? "null"); if (s?.chat && Array.isArray(s.turns)) { chat.current = s.chat; setTurns(s.turns); } } catch { /* storage is off */ }
  }, [key]);
  useEffect(() => { if (open && dlg.current && !dlg.current.open) dlg.current.showModal(); }, [open]);

  async function ask(q: string) {
    setErr(""); setBusy(true);
    const before = turns;
    setTurns([...before, { q, a: "" }]);
    const res = await fetch("/api/assistant", { method: "POST", body: JSON.stringify({ brandId, text: q, chat: chat.current, lang }) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok || !j?.answer) { setTurns(before); setErr(j?.error ?? t.page.failed); return; }
    chat.current = j.chat;
    const now = [...before, { q, a: j.answer, kind: j.kind, next: j.next }];
    setTurns(now);
    try { sessionStorage.setItem(key, JSON.stringify({ chat: j.chat, turns: now })); } catch { /* storage is off */ }
  }

  const close = () => dlg.current?.close();
  const write = (q: string) => { close(); openContact(brandId, q); };

  /** The button that helps next. A question the page can't answer always leads to the business. */
  function step(x: Turn) {
    const go = x.kind === "not_in_facts" && (x.next === "none" || !x.next) ? "message" : x.next;
    const c = "btn btn-ghost !min-h-11";
    if (go === "call" && steps.call) return <a className={c} href={`tel:${steps.call.replace(/[^\d+]/g, "")}`} onClick={() => tapLead(brandId, "call")}>{fill(t.brand.callBtn, { phone: steps.call })}</a>;
    if (go === "order" && steps.order) return <a className={c} href={steps.order} onClick={close}>{g.toOrder}</a>;
    if (go === "book" && steps.book) return <a className={c} href={steps.book} onClick={close}>{g.toBook}</a>;
    return go && go !== "none" ? <button type="button" className={c} onClick={() => write(x.kind === "not_in_facts" ? x.q : "")}>{g.toMessage}</button> : null;
  }

  return (
    <>
      <button type="button" data-testid="assistant-open" onClick={() => setOpen(true)}
        className={`btn btn-primary fixed right-4 z-20 !rounded-full shadow-lg sm:bottom-6 sm:right-6 ${raised ? "bottom-[calc(5rem+env(safe-area-inset-bottom))]" : "bottom-[calc(1rem+env(safe-area-inset-bottom))]"}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4zM8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" /></svg>
        {g.open}
      </button>
      <dialog ref={dlg} onClose={() => setOpen(false)} aria-labelledby="assistant-title"
        className="surface m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden p-0 text-ink backdrop:bg-black/40 sm:left-auto sm:right-6 sm:top-auto sm:bottom-6 sm:h-[min(640px,calc(100dvh-48px))] sm:w-[420px] sm:rounded-2xl sm:shadow-2xl">
        {open && (
          <div className="flex h-full flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-line py-3 pl-4 pr-3">
              <div className="min-w-0">
                <h2 id="assistant-title" className="truncate font-display text-lg font-bold">{name}</h2>
                <p className="text-sm text-muted">{g.isAi}</p>
              </div>
              <button type="button" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-paper" aria-label={t.page.close} onClick={close}>✕</button>
            </div>
            <Talk turns={turns} busy={busy} err={err} hello={fill(g.hello, { name })} ideas={ideasFor(has, g)} onAsk={ask} extra={step} inputId="assistant-q" />
            <p className="px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-[13px] leading-snug text-muted">{fill(g.privacy, { name })}</p>
          </div>
        )}
      </dialog>
    </>
  );
}
