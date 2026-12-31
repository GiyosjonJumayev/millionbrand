"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { ACCENT_PRESETS, BG_PRESETS, CATALOG_VIEWS, CORNERS, FILLS, FONTS, HEROES, LAYOUTS, LOOK_PLAN, PAGE_TYPES, PHOTO_VIEWS, TYPE_PLAN, applyType, needs, type Design, type PageType, type Plan } from "@/lib/design";
import { BrandPageView } from "./page/BrandPageView";
import { buttonName } from "./page/buttons";
import { Sketch } from "./page/Sketch";
import type { PageData, PageSlots } from "./page/types";
import { AdvertsTab, type CampaignRow } from "./builder/AdvertsTab";
import { ButtonsTab } from "./builder/ButtonsTab";
import { PhotosTab, type EditorPhoto } from "./builder/PhotosTab";
import { PlanTab, type Prices } from "./builder/PlanTab";
import { SectionsTab } from "./builder/SectionsTab";
import { useDraft, type Draft } from "./builder/state";
import { TABS, type Tab } from "./builder/tabs";
import { Choice, Colours, Field, PlanTag } from "./builder/ui";

type Props = {
  page: PageData; draft: Draft; rev: number; helper: boolean; ai: boolean; slots: PageSlots; tab: Tab; suggested: PageType;
  plan: Plan; until: string | null; prices: Prices; limits: Record<Plan, { photos: number; sections: number }>;
  photos: EditorPhoto[]; campaigns: CampaignRow[]; site: string; links: Record<string, string>;
  steps: Record<"cover" | "photos" | "about" | "sections" | "contact" | "hours", boolean>;
};

/**
 * The owner's page editor: settings on the left, the real page on the right, redrawn on every change. Anything can
 * be tried on any plan; the editor says plainly what visitors won't see until the page has the right plan.
 */
export function PageBuilder(p: Props) {
  const { t, lang, href } = useI18n();
  const g = t.builder;
  const router = useRouter();
  const { draft, change, undo, redo, canUndo, canRedo, dirty, markSaved } = useDraft(p.draft);
  const [tab, setTab] = useState<Tab>(p.tab);
  const [device, setDevice] = useState<"phone" | "desktop">("desktop");
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // The version this editor opened. The server refuses a save over someone else's newer one.
  const rev = useRef(p.rev);
  const panel = useRef<HTMLDivElement>(null);

  // Warn before leaving with unsaved changes, and offer the usual shortcuts.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const k = e.key.toLowerCase();
    if (k === "s") { e.preventDefault(); void save(); }
    if (k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  async function save() {
    setBusy(true); setMsg(null);
    const sent = draft;
    const res = await fetch(`/api/brands/${p.page.id}/page`, { method: "PUT", body: JSON.stringify({ ...sent, rev: rev.current }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { markSaved(sent); const j = await res.json().catch(() => ({})); rev.current = j.rev ?? rev.current; setMsg({ ok: true, text: j.waiting ? t.safety.savedLinks : t.page.saved }); router.refresh(); return true; }
    setMsg({ ok: false, text: ((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? t.page.failed });
    return false;
  }

  const go = (x: Tab) => { setTab(x); setPane("edit"); panel.current?.scrollTo({ top: 0 }); };
  const d = draft.design;
  const look = (v: Partial<Design>, key?: string) => change((x) => ({ ...x, design: { ...x.design, ...v } }), key);
  const planOfLook = (k: string) => (v: string) => LOOK_PLAN[`${k}.${v}`];
  const missing = useMemo(
    // The booking section only counts once the owner has switched booking on.
    () => needs(d, draft.blocks.filter((b) => b.kind !== "booking" || p.page.booking), p.plan, p.limits), [d, draft.blocks, p.plan, p.limits, p.page.booking]);
  const topPlan: Plan = missing.some((m) => m.plan === "pro") ? "pro" : "plus";
  const needName = (m: (typeof missing)[number]) =>
    m.what === "type" ? (g.types as Record<string, string[]>)[m.kind!][0]
      : m.what === "block" ? (g.blocks as Record<string, string[]>)[m.kind!][0]
      : m.what === "button" ? fill(g.needButton, { name: buttonName(m.kind as "link", t) })
      : (g.needs as Record<string, string>)[m.what];
  const shown: PageData = { ...p.page, hours: draft.hours, whatsapp: draft.whatsapp.replace(/\D/g, "") };
  const steps = Object.entries(p.steps) as [keyof Props["steps"], boolean][];
  const pct = Math.round((steps.filter(([, v]) => v).length / steps.length) * 100);

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold leading-[1.05] sm:text-4xl">{t.page.title}</h1>
          <p className="mt-1 text-muted">{fill(t.page.progress, { pct })}{pct < 100 && <> · {steps.filter(([, v]) => !v).map(([k]) => (t.page.steps as Record<string, string>)[k]).join(", ")}</>}</p>
        </div>
        <a href={href(`/b/${p.page.slug}`)} className="btn btn-ghost" target="_blank">{t.page.view} ↗</a>
      </div>

      <div className="sticky top-0 z-30 -mx-4 mt-4 flex flex-wrap items-center gap-1.5 sm:gap-2 border-y border-line bg-white/95 px-4 py-2 backdrop-blur">
        <button type="button" className="btn btn-ghost !min-h-10 !px-3" onClick={undo} disabled={!canUndo} aria-label={g.undo} title={g.undo}>↶</button>
        <button type="button" className="btn btn-ghost !min-h-10 !px-3" onClick={redo} disabled={!canRedo} aria-label={g.redo} title={g.redo}>↷</button>
        <button type="button" className="btn btn-ghost !min-h-10 !px-3 lg:hidden" onClick={() => setPane(pane === "edit" ? "preview" : "edit")} data-testid="toggle-preview">{pane === "edit" ? g.preview : g.edit}</button>
        <span role={msg && !msg.ok ? "alert" : "status"} className={`order-last basis-full text-sm empty:hidden sm:order-none sm:ml-auto sm:basis-auto ${msg && !msg.ok ? "text-red-700" : "text-muted"}`} data-testid="save-state">{msg && (!msg.ok || !dirty) ? msg.text : dirty ? g.unsaved : ""}</span>
        <button type="button" className="btn btn-primary !min-h-10 ml-auto !px-3 sm:!px-5" onClick={save} disabled={busy || !dirty} data-testid="save-page">{busy ? t.page.saving : t.page.save}</button>
      </div>

      {missing.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-amber-950" data-testid="needs">
          <p className="min-w-0 flex-1 basis-72 text-[15px]"><strong>{g.needTitle}</strong> {missing.map(needName).join(", ")}.</p>
          <button type="button" className="btn btn-sun !min-h-10" onClick={() => go("plan")}>{fill(g.get, { plan: topPlan === "pro" ? "Page Pro" : "Page Plus" })}</button>
        </div>
      )}

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(380px,440px)_minmax(0,1fr)]">
        <div className={pane === "preview" ? "hidden lg:block" : ""}>
          <div role="tablist" aria-label={t.page.title} className="flex flex-wrap gap-1.5">
            {TABS.map((x) => <button key={x} type="button" role="tab" id={`tab-${x}`} aria-selected={tab === x} aria-controls="builder-panel" data-testid={`tab-${x}`} onClick={() => go(x)}
              className={`min-h-10 rounded-full px-3.5 text-[15px] font-semibold ${tab === x ? "bg-ink text-white" : "bg-paper hover:bg-brand-50"}`}>{g.tabs[x]}</button>)}
          </div>
          <div ref={panel} id="builder-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-4 lg:-ml-1.5 lg:max-h-[calc(100vh-150px)] lg:overflow-y-auto lg:pb-6 lg:pl-1.5 lg:pr-3">
            {tab === "type" && (
              <div>
                <p className="text-muted">{g.typeLead}</p>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {PAGE_TYPES.map((x) => (
                    <button key={x} type="button" aria-pressed={d.type === x} data-testid={`type-${x}`} onClick={() => change((v) => ({ ...v, ...applyType(v.design, v.blocks, x) }))}
                      className={`flex flex-col rounded-xl border p-3 text-left ${d.type === x ? "border-brand-600 ring-2 ring-brand-500" : "border-line hover:border-brand-200"}`}>
                      <Sketch type={x} />
                      <span className="mt-2 flex w-full items-start justify-between gap-1 font-semibold leading-tight">{(g.types as Record<string, string[]>)[x][0]} <PlanTag plan={TYPE_PLAN[x]} have={p.plan} /></span>
                      <span className="mt-1 text-sm text-muted">{(g.types as Record<string, string[]>)[x][1]}</span>
                      {p.suggested === x && <span className="mt-2 text-sm font-semibold text-emerald-700">{g.suggested}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {tab === "sections" && <SectionsTab blocks={draft.blocks} page={shown} change={change} have={p.plan} max={p.limits[p.plan].sections} open={open} setOpen={setOpen} links={p.links} />}
            {tab === "look" && (
              <div className="space-y-7">
                <Colours label={g.bg} value={d.bg} presets={BG_PRESETS} have={p.plan} onChange={(bg) => look({ bg }, "bg")} />
                <Choice label={g.fill} value={d.fill} options={FILLS} names={g.fills} plans={planOfLook("fill")} have={p.plan} onChange={(v) => look({ fill: v })} />
                {d.fill === "gradient" && <Colours label={g.bg2} value={d.bg2} presets={BG_PRESETS} have="plus" onChange={(bg2) => look({ bg2 }, "bg2")} />}
                <Colours label={g.accent} value={d.accent} presets={ACCENT_PRESETS} own={p.page.color} have={p.plan} onChange={(accent) => look({ accent }, "accent")} />
                <Choice label={g.hero} value={d.hero} options={HEROES} names={g.heroes} plans={planOfLook("hero")} have={p.plan} onChange={(hero) => look({ hero })} />
                <Choice label={g.layout} value={d.layout} options={LAYOUTS} names={g.layouts} have={p.plan} onChange={(layout) => look({ layout })} />
                <Choice label={g.catalog} value={d.catalog} options={CATALOG_VIEWS} names={g.catalogs} plans={planOfLook("catalog")} have={p.plan} onChange={(catalog) => look({ catalog })} />
                <Choice label={g.photosView} value={d.photos} options={PHOTO_VIEWS} names={g.photoViews} plans={planOfLook("photos")} have={p.plan} onChange={(photos) => look({ photos })} />
                <Choice label={g.font} value={d.font} options={FONTS} names={g.fonts} plans={planOfLook("font")} have={p.plan} onChange={(font) => look({ font })} />
                <Choice label={g.corners} value={d.corners} options={CORNERS} names={g.cornerNames} plans={planOfLook("corners")} have={p.plan} onChange={(corners) => look({ corners })} />
              </div>
            )}
            {tab === "buttons" && (
              <div>
                <ButtonsTab design={d} blocks={draft.blocks} page={shown} change={change} have={p.plan} />
                <div className="mt-6 grid gap-4">
                  <Field id="pg-wa" label={t.page.whatsapp} hint={t.page.whatsappHint}><input id="pg-wa" className="input" inputMode="tel" value={draft.whatsapp} placeholder="+998 90 123 45 67" onChange={(e) => change((x) => ({ ...x, whatsapp: e.target.value }), "wa")} /></Field>
                  <Field id="pg-hours" label={t.page.hours}><textarea id="pg-hours" className="input min-h-24" maxLength={400} value={draft.hours} placeholder={t.page.hoursPh} onChange={(e) => change((x) => ({ ...x, hours: e.target.value }), "hours")} /></Field>
                  <a href={p.links.about} target="_blank" className="font-semibold text-brand-600 hover:underline">{g.contactEdit} ↗</a>
                </div>
              </div>
            )}
            {tab === "photos" && <PhotosTab brandId={p.page.id} cover={p.page.cover} photos={p.photos} limit={p.limits[p.plan].photos} max={p.limits.pro.photos} onPlan={() => go("plan")} />}
            {tab === "adverts" && <AdvertsTab brandId={p.page.id} slug={p.page.slug} design={d} change={change} have={p.plan} campaigns={p.campaigns} site={p.site} onPlan={() => go("plan")} />}
            {tab === "plan" && <PlanTab brandId={p.page.id} plan={p.plan} until={p.until} prices={p.prices} live={p.page.live} helper={p.helper} ai={p.ai} dirty={dirty} save={save} />}
          </div>
        </div>

        <section aria-label={g.preview} className={`min-w-0 ${pane === "edit" ? "hidden lg:block" : ""}`}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm text-muted">{g.previewHint}</p>
            <div className="hidden rounded-xl bg-paper p-1 lg:inline-flex" role="group" aria-label={g.preview}>
              {(["desktop", "phone"] as const).map((x) => <button key={x} type="button" aria-pressed={device === x} onClick={() => setDevice(x)} data-testid={`device-${x}`} className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${device === x ? "bg-white shadow-sm" : "text-muted"}`}>{g.devices[x]}</button>)}
            </div>
          </div>
          {/* A click in the preview opens that section's settings; nothing in it navigates or sends. */}
          <div data-testid="preview" className={`mx-auto max-h-[calc(100vh-170px)] overflow-y-auto rounded-2xl border border-line shadow-sm ${device === "phone" ? "lg:w-[390px]" : ""}`}
            onSubmitCapture={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onClickCapture={(e) => {
              e.preventDefault(); e.stopPropagation();
              const el = e.target as HTMLElement;
              if (el.closest("[data-testid^=buttons-]")) { go("buttons"); return; }
              const id = el.closest<HTMLElement>("[data-block]")?.dataset.block;
              if (id) { go("sections"); setOpen(id); }
            }}>
            <BrandPageView page={shown} design={d} blocks={draft.blocks} slots={p.slots} t={t} lang={lang} preview />
          </div>
        </section>
      </div>
    </div>
  );
}
