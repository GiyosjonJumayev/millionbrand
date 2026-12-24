"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import type { SetupStatus } from "@/lib/setups";

function useAct(id: number) {
  const router = useRouter();
  const { t } = useI18n();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  async function act(action: string, body: object = {}) {
    setBusy(action); setErr("");
    const res = await fetch(`/api/admin/setups/${id}`, { method: "POST", body: JSON.stringify({ action, ...body }) }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { error?: string } | null;
    setBusy("");
    if (!res?.ok) { setErr(j?.error ?? t.page.failed); return false; }
    router.refresh();
    return true;
  }
  return { act, busy, err };
}

/** The next step of a set-up: start it, or tell the owner it is ready. */
export function SetupStep({ id, status }: { id: number; status: SetupStatus }) {
  const { t } = useI18n();
  const { act, busy, err } = useAct(id);
  return (
    <>
      <button type="button" className="btn btn-sun !min-h-10" disabled={!!busy} onClick={() => act(status === "working" ? "ready" : "start")} data-testid="setup-step">{status === "working" ? t.setup.tellReady : t.setup.start}</button>
      {err && <p role="alert" className="w-full text-sm text-red-300">{err}</p>}
    </>
  );
}

/** Puts one of the owner's photos on the page. */
export function UseFile({ id, fileId, used }: { id: number; fileId: number; used: boolean }) {
  const { t } = useI18n();
  const g = t.setup;
  const { act, busy, err } = useAct(id);
  return (
    <div className="mt-1 space-y-0.5 text-sm">
      {(["photo", "cover"] as const).map((as) => <button key={as} type="button" disabled={!!busy} className="block min-h-7 text-left font-semibold text-brand-600 hover:underline" onClick={() => act("file", { fileId, as })} data-testid={`use-${as}`}>{as === "photo" ? g.toPhotos : g.toCover}</button>)}
      {used && <p className="text-emerald-700">✓ {g.onPage}</p>}
      {err && <p role="alert" className="text-red-700">{err}</p>}
    </div>
  );
}

/** Everything an admin decides about a request. */
export function SetupActions({ id, status, paid }: { id: number; status: SetupStatus; paid: boolean }) {
  const { t } = useI18n();
  const g = t.setup;
  const { act, busy, err } = useAct(id);
  const [text, setText] = useState("");
  const [closing, setClosing] = useState(false);
  const b = (action: string, label: string, cls = "btn-primary") => <button key={action} type="button" className={`btn ${cls}`} disabled={!!busy} onClick={() => act(action)} data-testid={`act-${action}`}>{label}</button>;
  return (
    <div className="mt-5 space-y-4 border-t border-line pt-4">
      <div className="flex flex-wrap gap-2 empty:hidden">
        {(status === "asked" || status === "unpaid") && b("free", g.doFree, status === "asked" ? "btn-primary" : "btn-ghost")}
        {status === "asked" && b("price", g.notFree, "btn-ghost")}
        {status === "todo" && b("start", g.start)}
        {status === "working" && b("ready", g.tellReady)}
        {status === "ready" && b("start", g.reopen, "btn-ghost")}
      </div>
      <div>
        <label className="label" htmlFor={`st-${id}`}>{closing ? g.reason : g.writeOwner}</label>
        <textarea id={`st-${id}`} className="input min-h-20" maxLength={closing ? 1000 : 2000} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="mt-2 flex flex-wrap gap-2">
          {closing ? (
            <>
              <button type="button" className="btn btn-ghost !text-red-700" disabled={!!busy || !text.trim()} onClick={async () => { if (await act("decline", { text })) setText(""); }} data-testid="act-decline">{paid ? g.closeRefund : g.closeRequest}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setClosing(false)}>{g.back}</button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-ghost" disabled={!!busy || !text.trim()} onClick={async () => { if (await act("message", { text })) setText(""); }} data-testid="act-message">{g.sendMessage}</button>
              <button type="button" className="btn btn-ghost !text-red-700" onClick={() => setClosing(true)} data-testid="act-close">{g.cantDo}</button>
            </>
          )}
        </div>
      </div>
      {err && <p role="alert" className="text-red-700">{err}</p>}
    </div>
  );
}
