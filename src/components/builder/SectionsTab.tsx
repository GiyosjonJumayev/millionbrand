"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { BLOCK_PLAN, CUSTOM, emptyBlock, isBuiltin, isEmpty, youtubeId, type Block, type BlockData, type BlockItem, type CustomKind, type Plan } from "@/lib/design";
import type { PageData } from "../page/types";
import type { Change } from "./state";
import { Field, PlanTag, Switch } from "./ui";

/** "2027-01-05T18:00" in the owner's clock, with their offset, so the countdown is right everywhere. */
function withOffset(local: string) {
  if (!local) return "";
  const m = -new Date(local).getTimezoneOffset();
  const p = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${local.slice(0, 16)}${m < 0 ? "-" : "+"}${p(Math.abs(m) / 60)}:${p(Math.abs(m) % 60)}`;
}

/** The page's sections: order them, switch them on or off, and fill in the owner's own ones. */
export function SectionsTab({ blocks, page, change, have, max, open, setOpen, links }: {
  blocks: Block[]; page: PageData; change: Change; have: Plan; max: number; open: string | null; setOpen: (id: string | null) => void; links: Record<string, string>;
}) {
  const { t } = useI18n();
  const g = t.builder;
  const names = g.blocks as Record<string, string[]>;
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const openRef = useRef<HTMLLIElement>(null);
  useEffect(() => { openRef.current?.scrollIntoView({ block: "nearest" }); }, [open]);

  const setBlocks = (fn: (b: Block[]) => Block[], key?: string) => change((d) => ({ ...d, blocks: fn(d.blocks) }), key);
  const patch = (id: string, v: Partial<Block>, key?: string) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...v } : b)), key && `${id}.${key}`);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length || from === to) return;
    setBlocks((bs) => { const n = [...bs]; n.splice(to, 0, n.splice(from, 1)[0]); return n; }, "move");
  };
  const add = (kind: CustomKind) => {
    const b = emptyBlock(kind, `n${Date.now().toString(36)}`);
    setBlocks((bs) => { const i = bs.findIndex((x) => x.kind === "contact"); const n = [...bs]; n.splice(i < 0 ? n.length : i, 0, b); return n; });
    setAdding(false);
    setOpen(b.id);
  };
  const own = blocks.filter((b) => !isBuiltin(b.kind) && b.on && !isEmpty(b)).length;
  const missing = (b: Block) => ({ photos: !page.photos.length, catalog: !page.items.length, about: !page.about, booking: !page.booking }[b.kind as string] ?? false);

  return (
    <div>
      <p className="text-muted">{fill(g.sectionsLead, { n: own, max })}</p>
      <ul className="mt-4 space-y-2">
        {blocks.map((b, i) => {
          const isOpen = open === b.id;
          const empty = isEmpty(b) || missing(b);
          return (
            <li key={b.id} ref={isOpen ? openRef : undefined} data-testid="block-item" data-kind={b.kind}
              onDragOver={(e) => { if (drag !== null) { e.preventDefault(); if (drag !== i) { move(drag, i); setDrag(i); } } }} onDrop={(e) => e.preventDefault()}
              className={`rounded-xl border bg-white ${isOpen ? "border-brand-500" : "border-line"} ${b.on ? "" : "opacity-70"} ${drag === i ? "shadow-lg" : ""}`}>
              <div className="flex items-center gap-1.5 p-2">
                <span draggable onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)} title={g.drag} aria-hidden="true" className="hidden cursor-grab px-1 text-xl leading-none text-muted sm:block">⠿</span>
                <button type="button" className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg px-2 text-left hover:bg-paper" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : b.id)}>
                  <span className="flex max-w-full items-center gap-2 font-semibold"><span className="truncate">{b.title || names[b.kind][0]}</span> <PlanTag plan={BLOCK_PLAN[b.kind]} have={have} /></span>
                  {(empty || b.title) && <span className="truncate text-sm text-muted">{empty ? g.emptyTag : names[b.kind][0]}</span>}
                </button>
                <button type="button" className="grid h-10 w-9 place-items-center rounded-lg hover:bg-paper disabled:opacity-30" aria-label={`${t.page.moveUp}: ${b.title || names[b.kind][0]}`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
                <button type="button" className="grid h-10 w-9 place-items-center rounded-lg hover:bg-paper disabled:opacity-30" aria-label={`${t.page.moveDown}: ${b.title || names[b.kind][0]}`} disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)}>↓</button>
                <Switch on={b.on} label={`${g.show}: ${b.title || names[b.kind][0]}`} onChange={(on) => patch(b.id, { on })} />
              </div>
              {isOpen && (
                <div className="space-y-4 border-t border-line p-4">
                  <p className="text-sm text-muted">{names[b.kind][1]}</p>
                  {b.kind !== "offers" && b.kind !== "reviews" && (
                    <Field id={`t-${b.id}`} label={t.page.sectionTitle}>
                      <input id={`t-${b.id}`} className="input" maxLength={80} value={b.title} placeholder={names[b.kind][0]} onChange={(e) => patch(b.id, { title: e.target.value }, "title")} />
                    </Field>
                  )}
                  {links[b.kind] && <a className="btn btn-ghost" href={links[b.kind]} target="_blank">{(g.manage as Record<string, string>)[b.kind]} ↗</a>}
                  {!isBuiltin(b.kind) && (
                    <>
                      <Field id={`b-${b.id}`} label={t.page.sectionBody}>
                        <textarea id={`b-${b.id}`} className={`input ${b.kind === "text" ? "min-h-36" : "min-h-20"}`} maxLength={3000} value={b.body} placeholder={b.kind === "text" ? t.page.sectionBodyPh : g.optional} onChange={(e) => patch(b.id, { body: e.target.value }, "body")} />
                      </Field>
                      <DataFields b={b} page={page} set={(v, key) => patch(b.id, { data: { ...b.data, ...v } }, key)} />
                      <button type="button" className="btn btn-ghost !min-h-10 text-red-700" onClick={() => { setBlocks((bs) => bs.filter((x) => x.id !== b.id)); setOpen(null); }}>{t.page.removeSection}</button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <button type="button" className="btn btn-primary mt-4 w-full" aria-expanded={adding} data-testid="add-section" onClick={() => setAdding(!adding)}>+ {t.page.addSection}</button>
      {adding && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {CUSTOM.map((k) => (
            <li key={k}>
              <button type="button" className="h-full w-full rounded-xl border border-line p-3 text-left hover:border-brand-200 hover:bg-brand-50" data-testid={`add-${k}`} onClick={() => add(k)}>
                <span className="flex items-center justify-between gap-2 font-semibold">{names[k][0]} <PlanTag plan={BLOCK_PLAN[k]} have={have} /></span>
                <span className="mt-0.5 block text-sm text-muted">{names[k][1]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DataFields({ b, page, set }: { b: Block; page: PageData; set: (v: Partial<BlockData>, key?: string) => void }) {
  const { t } = useI18n();
  const g = t.builder;
  const id = b.id;
  const d = b.data;
  const hasItems = ["cards", "steps", "faq", "numbers", "team", "form"].includes(b.kind);
  const items = d.items ?? [];
  const setItem = (i: number, v: Partial<BlockItem>, key: string) => set({ items: items.map((x, k) => (k === i ? { ...x, ...v } : x)) }, `i${i}.${key}`);
  const [titleName, textName] = (g.itemNames as Record<string, string[]>)[b.kind] ?? g.itemNames.cards;

  return (
    <>
      {(b.kind === "text" || b.kind === "banner") && <PhotoPick page={page} value={d.photo} onChange={(photo) => set({ photo })} />}
      {b.kind === "video" && (
        <Field id={`v-${id}`} label={g.videoLink} hint={d.url && !youtubeId(d.url) ? g.videoBad : g.videoHint}>
          <input id={`v-${id}`} type="url" inputMode="url" className="input" value={d.url ?? ""} placeholder="https://youtu.be/…" onChange={(e) => set({ url: e.target.value.trim() }, "url")} />
        </Field>
      )}
      {b.kind === "event" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`e-${id}`} label={g.eventAt}><input id={`e-${id}`} type="datetime-local" className="input" value={(d.at ?? "").slice(0, 16)} onChange={(e) => set({ at: withOffset(e.target.value) }, "at")} /></Field>
          <Field id={`p-${id}`} label={g.eventPlace}><input id={`p-${id}`} className="input" maxLength={160} value={d.place ?? ""} onChange={(e) => set({ place: e.target.value }, "place")} /></Field>
        </div>
      )}
      {b.kind === "banner" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`l-${id}`} label={g.buttonText}><input id={`l-${id}`} className="input" maxLength={40} value={d.label ?? ""} onChange={(e) => set({ label: e.target.value }, "label")} /></Field>
          <Field id={`u-${id}`} label={g.buttonLink}><input id={`u-${id}`} type="url" className="input" value={d.url ?? ""} placeholder="https://…" onChange={(e) => set({ url: e.target.value }, "url")} /></Field>
        </div>
      )}
      {b.kind === "form" && <Field id={`l-${id}`} label={g.buttonText}><input id={`l-${id}`} className="input" maxLength={40} value={d.label ?? ""} placeholder={g.request.send} onChange={(e) => set({ label: e.target.value }, "label")} /></Field>}
      {hasItems && (
        <div>
          {b.kind === "form" && <p className="label">{g.formOptions}</p>}
          <ol className="space-y-3">
            {items.map((it, i) => (
              <li key={i} className="rounded-xl bg-paper p-3">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1"><label className="label" htmlFor={`i-${id}-${i}`}>{titleName}</label>
                    <input id={`i-${id}-${i}`} className="input" maxLength={140} value={it.title} onChange={(e) => setItem(i, { title: e.target.value }, "t")} /></div>
                  <button type="button" className="grid h-11 w-10 place-items-center rounded-lg text-red-700 hover:bg-white" aria-label={`${t.page.delete}: ${it.title || i + 1}`} onClick={() => set({ items: items.filter((_, k) => k !== i) })}>✕</button>
                </div>
                {b.kind !== "form" && (
                  <div className="mt-2"><label className="label" htmlFor={`x-${id}-${i}`}>{textName}</label>
                    <textarea id={`x-${id}-${i}`} rows={b.kind === "numbers" || b.kind === "team" ? 1 : 2} className="input" maxLength={1000} value={it.text} onChange={(e) => setItem(i, { text: e.target.value }, "x")} /></div>
                )}
                {(b.kind === "cards" || b.kind === "team") && <div className="mt-2"><PhotoPick page={page} value={it.photo} onChange={(photo) => setItem(i, { photo }, "p")} /></div>}
              </li>
            ))}
          </ol>
          {items.length < 24 && <button type="button" className="btn btn-ghost mt-3" data-testid="add-item" onClick={() => set({ items: [...items, { title: "", text: "" }] })}>+ {g.addItem}</button>}
        </div>
      )}
    </>
  );
}

/** Chooses one of the page's own photos. */
function PhotoPick({ page, value, onChange }: { page: PageData; value?: string; onChange: (file: string | undefined) => void }) {
  const { t } = useI18n();
  const g = t.builder;
  if (!page.photos.length) return <p className="text-sm text-muted">{g.photoNone}</p>;
  return (
    <fieldset>
      <legend className="label">{g.photo}</legend>
      <div className="flex gap-2 overflow-x-auto p-1">
        <button type="button" aria-pressed={!value} onClick={() => onChange(undefined)} className={`grid h-14 w-16 shrink-0 place-items-center rounded-lg border bg-white text-sm ${!value ? "border-brand-600 ring-2 ring-brand-500" : "border-line"}`}>{g.noPhoto}</button>
        {page.photos.map((p, i) => (
          <button key={p.file} type="button" aria-pressed={value === p.file} aria-label={p.caption || `${g.photo} ${i + 1}`} onClick={() => onChange(p.file)} className={`h-14 w-16 shrink-0 overflow-hidden rounded-lg ${value === p.file ? "ring-3 ring-brand-500" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
