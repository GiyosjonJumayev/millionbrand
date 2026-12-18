"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";
import { useSaved } from "./useSaved";
import { Verified } from "./Verified";

type Row = { slug: string; name: string; category: string; city: string; logo: string; tagline: string; verified: boolean };

export function SavedList() {
  const { lang, t, href } = useI18n();
  const { list, toggle } = useSaved();
  const [rows, setRows] = useState<Row[] | null>(null);
  const key = list.join(",");

  useEffect(() => {
    if (!key) { setRows([]); return; }
    fetch(`/api/brands?lang=${lang}&slugs=${encodeURIComponent(key)}`).then((r) => r.json()).then((j) => {
      const by = new Map((j.rows as Row[]).map((r) => [r.slug, r]));
      setRows(key.split(",").map((s) => by.get(s)).filter(Boolean) as Row[]);
    });
  }, [key, lang]);

  if (rows === null) return <p className="mt-8 text-muted" aria-busy="true">…</p>;
  if (!rows.length)
    return (
      <div className="mt-8 rounded-2xl bg-paper p-10 text-center">
        <h2 className="font-display text-2xl font-bold">{t.saved.emptyTitle}</h2>
        <p className="mt-2 text-muted">{t.saved.emptyText}</p>
        <Link href={href("/brands")} className="btn btn-primary mt-5">{t.saved.browse}</Link>
      </div>
    );
  return (
    <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((b) => (
        <li key={b.slug} className="card flex gap-4 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={b.logo} alt="" width={64} height={64} className="h-16 w-16 shrink-0 rounded-xl border border-line object-contain" />
          <div className="min-w-0 flex-1">
            <Link href={href(`/b/${b.slug}`)} className="flex items-center gap-1.5 font-semibold hover:text-brand-700">
              <span className="truncate">{b.name}</span>{b.verified && <Verified label={t.brand.verified} />}
            </Link>
            <div className="text-sm text-muted">{(t.categories as Record<string, string>)[b.category]}{b.city ? ` · ${b.city}` : ""}</div>
            <p className="mt-1 line-clamp-2 text-[15px] text-ink/80">{b.tagline}</p>
            <button className="mt-2 text-sm text-muted underline-offset-2 hover:underline" onClick={() => toggle(b.slug)}>{t.saved.remove}</button>
          </div>
        </li>
      ))}
    </ul>
  );
}
