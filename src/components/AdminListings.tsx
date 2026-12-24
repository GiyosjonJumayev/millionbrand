"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill, LOCALE_NAMES, LOCALES, num } from "@/i18n/config";
import { CATEGORIES } from "@/lib/config";

type Check = {
  total: number; add: number; skip: number; moreIssues: number;
  sample: { name: string; category: string; city: string; phone: string }[];
  issues: { line: number; name: string; add: boolean; issues: { kind: string; detail: string }[] }[];
};

/** Upload a list, see what would happen to each row, then add the pages. */
export function ListingImport({ countries, templateHref }: { countries: string[]; templateHref: string }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const l = t.listings.admin;
  const cat = t.categories as Record<string, string>;
  const form = useRef<HTMLFormElement>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState<"" | "check" | "save">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(save: boolean) {
    if (!form.current) return;
    setBusy(save ? "save" : "check"); setMsg(null);
    const fd = new FormData(form.current);
    if (save) fd.set("save", "1");
    const res = await fetch("/api/admin/listings/import", { method: "POST", body: fd }).catch(() => null);
    const json = await res?.json().catch(() => ({}));
    setBusy("");
    if (!res?.ok) { setCheck(null); setMsg({ ok: false, text: json?.error ?? l.failed }); return; }
    if (!save) { setCheck(json); return; }
    setCheck(null);
    form.current.reset();
    setMsg({ ok: true, text: fill(l.saved, { n: num(json.added, lang) }) });
    router.refresh();
  }

  return (
    <form ref={form} onSubmit={(e) => { e.preventDefault(); run(false); }} onChange={() => { setCheck(null); setMsg(null); }} className="card space-y-4 p-5" data-testid="import">
      <p className="text-[15px] text-muted">{l.uploadLead} <a href={templateHref} download className="font-semibold text-brand-600 hover:underline">{l.template}</a></p>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="li-file">{l.file}</label>
          <input id="li-file" name="file" type="file" accept=".xlsx,.csv,.tsv,.txt" className="block w-full text-[15px] file:mr-3 file:cursor-pointer file:rounded-xl file:border file:border-line file:bg-white file:px-4 file:py-2.5 file:font-semibold hover:file:bg-brand-50" />
        </div>
        <div>
          <label className="label" htmlFor="li-text">{l.paste}</label>
          <textarea id="li-text" name="text" rows={3} className="input font-mono text-sm" />
        </div>
      </div>
      <fieldset>
        <legend className="font-semibold">{l.defaults}</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="li-cat">{t.listings.columns.category}</label>
            <select id="li-cat" name="category" className="input" defaultValue=""><option value="">{l.noDefault}</option>{CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{cat[c.slug]}</option>)}</select>
          </div>
          <div><label className="label" htmlFor="li-city">{t.listings.columns.city}</label><input id="li-city" name="city" className="input" /></div>
          <div>
            <label className="label" htmlFor="li-country">{t.form.country}</label>
            <input id="li-country" name="country" list="li-countries" defaultValue={countries[0]} className="input" />
            <datalist id="li-countries">{countries.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div>
            <label className="label" htmlFor="li-lang">{l.textLang}</label>
            <select id="li-lang" name="lang" className="input" defaultValue={lang}>{LOCALES.map((x) => <option key={x} value={x}>{LOCALE_NAMES[x]}</option>)}</select>
          </div>
        </div>
      </fieldset>
      <div><label className="label" htmlFor="li-source">{l.source}</label><input id="li-source" name="source" maxLength={200} placeholder={l.sourcePh} className="input" /></div>
      <p className="rounded-xl bg-sun/20 p-3 text-[15px]">{l.rights}</p>
      <button disabled={!!busy} className={`btn ${check?.add ? "btn-ghost" : "btn-primary"}`}>{busy === "check" ? l.checking : l.check}</button>

      {check && (
        <div className="space-y-4 border-t border-line pt-4" data-testid="import-check">
          <p role="status" className="text-lg font-semibold">{fill(l.result, { add: num(check.add, lang), total: num(check.total, lang), skip: num(check.skip, lang) })}</p>
          {check.sample.length > 0 && (
            <div>
              <p className="text-sm text-muted">{l.sample}</p>
              <ul className="mt-1 space-y-1 text-[15px]">
                {check.sample.map((s, i) => <li key={i}><span className="font-semibold">{s.name}</span> · {[cat[s.category], s.city, s.phone].filter(Boolean).join(" · ")}</li>)}
              </ul>
            </div>
          )}
          {check.issues.length > 0 && (
            <div>
              <p className="font-semibold">{l.issuesTitle}</p>
              <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line text-[15px]" tabIndex={0}>
                {check.issues.map((r) => (
                  <li key={r.line} className="flex flex-wrap gap-x-3 px-3 py-2">
                    <span className="text-muted">{fill(l.line, { n: r.line })}</span>
                    <span className="font-semibold">{r.name}</span>
                    <span className="min-w-0 break-words">{r.issues.map((x) => (l.issues as Record<string, string>)[x.kind] + (x.detail ? ` (${x.detail})` : "")).join(", ")}</span>
                    <span className={`ml-auto text-sm font-semibold ${r.add ? "text-emerald-700" : "text-red-700"}`}>{r.add ? l.kept : l.skipped}</span>
                  </li>
                ))}
              </ul>
              {check.moreIssues > 0 && <p className="mt-1 text-sm text-muted">{fill(l.more, { n: num(check.moreIssues, lang) })}</p>}
            </div>
          )}
          {check.add > 0 && <button type="button" disabled={!!busy} onClick={() => run(true)} className="btn btn-primary">{busy === "save" ? l.saving : fill(l.save, { n: num(check.add, lang) })}</button>}
        </div>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "font-semibold text-emerald-800" : "text-red-700"}>{msg.text}</p>}
    </form>
  );
}

function useAct() {
  const router = useRouter();
  const { t } = useI18n();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (body: object) => {
    setBusy(true); setErr("");
    const res = await fetch("/api/admin/listings", { method: "POST", body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { router.refresh(); return; }
    setErr((await res?.json().catch(() => ({})))?.error ?? t.listings.admin.failed);
  };
  return { act, busy, err };
}

export function ClaimDecision({ id }: { id: number }) {
  const { t } = useI18n();
  const l = t.listings.admin;
  const { act, busy, err } = useAct();
  const [reason, setReason] = useState("");
  return (
    <div className="mt-4 space-y-2">
      <label className="sr-only" htmlFor={`cr-${id}`}>{l.reasonPh}</label>
      <input id={`cr-${id}`} className="input" placeholder={l.reasonPh} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn btn-primary flex-1" onClick={() => act({ action: "claim", id, decision: "approved" })}>{l.approve}</button>
        <button disabled={busy || !reason.trim()} className="btn btn-ghost flex-1 !text-red-700" onClick={() => act({ action: "claim", id, decision: "rejected", reason })}>{l.reject}</button>
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </div>
  );
}

/** One action behind a second click when it can't be taken back. */
export function ListingButton({ body, label, danger, title }: { body: object; label: string; danger?: boolean; title?: string }) {
  const { t } = useI18n();
  const { act, busy, err } = useAct();
  const [sure, setSure] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy} title={title} onBlur={() => setSure(false)}
        onClick={() => { if (danger && !sure) { setSure(true); return; } setSure(false); act(body); }}
        className={`btn btn-ghost !min-h-10 !px-3 !py-1.5 text-sm ${danger ? "!text-red-700" : ""}`}>{sure ? t.listings.admin.sure : label}</button>
      {err && <span role="alert" className="text-sm text-red-700">{err}</span>}
    </span>
  );
}

/** Absolute claim link, to send to the owner by hand. */
export function CopyClaimLink({ path }: { path: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-ghost !min-h-10 !px-3 !py-1.5 text-sm"
      onClick={async () => { await navigator.clipboard?.writeText(window.location.origin + path).catch(() => {}); setDone(true); setTimeout(() => setDone(false), 2000); }}>
      {done ? t.listings.admin.copied : t.listings.admin.copy}
    </button>
  );
}
