"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill, INTL } from "@/i18n/config";

type Msg = { id: number; brand: string; name: string; email: string; phone: string; message: string; created_at: string; read_at: string | null };

export function InboxList({ initial }: { initial: Msg[] }) {
  const { lang, t } = useI18n();
  const o = t.owner;
  const [rows, setRows] = useState(initial);
  const [open, setOpen] = useState<number | null>(null);

  async function setRead(id: number, read: boolean) {
    setRows((r) => r.map((m) => (m.id === id ? { ...m, read_at: read ? new Date().toISOString() : null } : m)));
    await fetch(`/api/enquiries/${id}`, { method: "PATCH", body: JSON.stringify({ read }) });
  }

  if (!rows.length) return <p className="mt-8 rounded-2xl bg-paper p-8 text-center text-muted">{o.inboxEmpty}</p>;
  return (
    <ul className="mt-6 divide-y divide-line rounded-2xl border border-line">
      {rows.map((m) => {
        const isOpen = open === m.id;
        return (
          <li key={m.id} className={m.read_at ? "" : "bg-brand-50/60"}>
            <button className="flex w-full items-start gap-3 p-4 text-left" aria-expanded={isOpen}
              onClick={() => { setOpen(isOpen ? null : m.id); if (!m.read_at) setRead(m.id, true); }}>
              <span className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${m.read_at ? "bg-transparent" : "bg-brand-600"}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className={m.read_at ? "font-medium" : "font-bold"}>{m.name}</span>
                  <span className="text-sm text-muted">{new Date(m.created_at.replace(" ", "T") + "Z").toLocaleString(INTL[lang], { dateStyle: "medium", timeStyle: "short" })}</span>
                </span>
                <span className="block text-sm text-muted">{fill(o.forBrand, { brand: m.brand })}</span>
                <span className={`mt-1 block text-[15px] ${isOpen ? "whitespace-pre-line" : "truncate"}`}>{m.message}</span>
              </span>
            </button>
            {isOpen && (
              <div className="flex flex-wrap gap-2 px-4 pb-4 pl-9">
                <a className="btn btn-primary !min-h-10" href={`mailto:${m.email}?subject=${encodeURIComponent(m.brand)}`}>{o.reply}</a>
                {m.phone && <a className="btn btn-ghost !min-h-10" href={`tel:${m.phone.replace(/[^\d+]/g, "")}`}>{o.call} {m.phone}</a>}
                <button className="btn btn-ghost !min-h-10" onClick={() => setRead(m.id, false)}>{o.markUnread}</button>
                <span className="self-center text-sm text-muted">{m.email}</span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
