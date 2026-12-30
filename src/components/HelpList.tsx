"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { cyrToLat } from "@/i18n/translit";
import { fill } from "@/i18n/config";

type Item = { id: string; q: string; a: string; link: [string, string] | null };
export type HelpTopic = { id: string; title: string; items: Item[] };
type Labels = { search: string; noneTitle: string; none: string; found: string; copy: string; copied: string };

/** "To‘lov", "to'lov" and "тўлов" are the same word to someone searching. */
const plain = (s: string) => cyrToLat(s).replace(/[‘’ʻʼ'`]/g, "");

export function HelpList({ topics, labels }: { topics: HelpTopic[]; labels: Labels }) {
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState("");
  const index = useMemo(() => new Map(topics.flatMap((t) => t.items.map((i) => [i.id, plain(`${t.title} ${i.q} ${i.a}`)]))), [topics]);
  const words = plain(q).split(/\s+/).filter(Boolean);
  const shown = topics.map((t) => ({ ...t, items: t.items.filter((i) => words.every((w) => index.get(i.id)!.includes(w))) })).filter((t) => t.items.length);
  const found = shown.reduce((n, t) => n + t.items.length, 0);

  // A link to one answer (/help#refund) opens it.
  useEffect(() => {
    const open = () => {
      const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView({ block: "start" }); }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

  async function copy(id: string) {
    await navigator.clipboard.writeText(`${location.origin}${location.pathname}#${id}`).catch(() => null);
    setCopied(id);
  }

  return (
    <>
      <div className="relative mt-6">
        <label htmlFor="help-q" className="sr-only">{labels.search}</label>
        <input id="help-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={labels.search} className="input !min-h-14 !rounded-full !pl-12 text-lg" autoComplete="off" />
        <svg className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </div>
      <p role="status" className={words.length && found ? "mt-3 text-[15px] text-muted" : "sr-only"}>{words.length ? fill(labels.found, { n: found }) : ""}</p>

      {!words.length && (
        <nav className="mt-5 flex flex-wrap gap-2">
          {topics.map((t) => <a key={t.id} href={`#${t.id}`} className="rounded-full bg-paper px-4 py-2 text-[15px] font-semibold text-ink hover:bg-brand-50">{t.title}</a>)}
        </nav>
      )}

      {words.length > 0 && !found && (
        <div className="mt-8 rounded-2xl bg-paper p-6" data-testid="help-none">
          <p className="font-semibold">{fill(labels.noneTitle, { q: q.trim() })}</p>
          <p className="mt-1 text-[15px] text-muted">{labels.none}</p>
        </div>
      )}

      {shown.map((t) => (
        <section key={t.id} id={t.id} className="mt-10 scroll-mt-24">
          <h2 className="font-display text-2xl font-bold">{t.title}</h2>
          <div className="mt-3 divide-y divide-line border-y border-line">
            {t.items.map((i) => (
              <details key={i.id} id={i.id} className="group scroll-mt-24 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                  {i.q}
                  <span aria-hidden="true" className="text-2xl leading-none text-brand-600 transition group-open:rotate-45">+</span>
                </summary>
                <div className="mt-2 space-y-3 pr-8 text-[16px] leading-relaxed text-muted">
                  {i.a.split("\n\n").map((p) => <p key={p}>{p}</p>)}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
                  {i.link && <Link href={i.link[1]} className="py-1 font-semibold text-brand-600 hover:underline">{i.link[0]}</Link>}
                  <button type="button" onClick={() => copy(i.id)} className="py-1 text-muted hover:text-ink">{copied === i.id ? labels.copied : labels.copy}</button>
                </div>
              </details>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
