"use client";

import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { BUTTONS, BUTTON_PLAN, MAX_BUTTONS, button, type Block, type ButtonKind, type Design, type PageButton, type Plan } from "@/lib/design";
import { buttonName, targetOf } from "../page/buttons";
import { ButtonIcon } from "../page/PageButtons";
import type { PageData } from "../page/types";
import type { Change } from "./state";
import { Field, PlanTag, Switch } from "./ui";

/** Buttons with a target of their own; the rest act on the page itself. */
const TYPED: ButtonKind[] = ["call", "whatsapp", "telegram", "email", "website", "link"];

export function ButtonsTab({ design, blocks, page, change, have }: { design: Design; blocks: Block[]; page: PageData; change: Change; have: Plan }) {
  const { t } = useI18n();
  const g = t.builder;
  const list = design.buttons;
  const set = (fn: (b: PageButton[]) => PageButton[], key?: string) => change((d) => ({ ...d, design: { ...d.design, buttons: fn(d.design.buttons) } }), key);
  const patch = (id: string, v: Partial<PageButton>, key: string) => set((bs) => bs.map((b) => (b.id === id ? { ...b, ...v } : b)), `btn.${id}.${key}`);
  const move = (i: number, to: number) => set((bs) => { const n = [...bs]; n.splice(to, 0, n.splice(i, 1)[0]); return n; });
  const own: Partial<Record<ButtonKind, string>> = { call: page.phone, whatsapp: page.whatsapp && `+${page.whatsapp}`, telegram: page.socials.find(([k]) => k === "telegram")?.[1], email: page.email, website: page.website };
  const rest = BUTTONS.filter((k) => k === "link" || !list.some((b) => b.kind === k));

  return (
    <div>
      <p className="text-muted">{g.buttonsLead}</p>
      <ol className="mt-4 space-y-3">
        {list.map((b, i) => {
          const ready = targetOf(b, page, blocks) !== null;
          const name = buttonName(b.kind, t);
          return (
            <li key={b.id} className="rounded-xl border border-line p-3" data-testid="button-item" data-kind={b.kind}>
              <div className="flex items-center gap-2">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${i === 0 ? "bg-brand-600 text-white" : "bg-paper"}`}><ButtonIcon kind={b.kind} /></span>
                <span className="flex min-w-0 flex-1 items-center gap-2 font-semibold"><span className="truncate">{b.label || name}</span><PlanTag plan={BUTTON_PLAN[b.kind]} have={have} /></span>
                <button type="button" className="grid h-10 w-9 place-items-center rounded-lg hover:bg-paper disabled:opacity-30" aria-label={`${t.page.moveUp}: ${name}`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
                <button type="button" className="grid h-10 w-9 place-items-center rounded-lg hover:bg-paper disabled:opacity-30" aria-label={`${t.page.moveDown}: ${name}`} disabled={i === list.length - 1} onClick={() => move(i, i + 1)}>↓</button>
                <button type="button" className="grid h-10 w-9 place-items-center rounded-lg text-red-700 hover:bg-paper" aria-label={`${g.removeButton}: ${name}`} onClick={() => set((bs) => bs.filter((x) => x.id !== b.id))}>✕</button>
              </div>
              <div className={`mt-3 grid gap-3 ${TYPED.includes(b.kind) ? "sm:grid-cols-2" : ""}`}>
                <Field id={`bl-${b.id}`} label={g.buttonText}><input id={`bl-${b.id}`} className="input" maxLength={40} value={b.label} placeholder={name} onChange={(e) => patch(b.id, { label: e.target.value }, "l")} /></Field>
                {TYPED.includes(b.kind) && (
                  <Field id={`bv-${b.id}`} label={(g.buttonValue as Record<string, string>)[b.kind]}>
                    <input id={`bv-${b.id}`} className="input" maxLength={300} value={b.value} placeholder={own[b.kind] || (g.buttonPh as Record<string, string>)[b.kind]} onChange={(e) => patch(b.id, { value: e.target.value }, "v")} />
                  </Field>
                )}
              </div>
              {!ready && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="button-missing">{(g.buttonMissing as Record<string, string>)[b.kind]}</p>}
            </li>
          );
        })}
      </ol>
      {list.length < MAX_BUTTONS ? (
        <>
          <h3 className="mt-6 font-semibold">{g.addButton}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {rest.map((k) => (
              <button key={k} type="button" data-testid={`add-button-${k}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-line px-3 text-[15px] font-medium hover:border-brand-500 hover:bg-brand-50"
                onClick={() => set((bs) => [...bs, k === "link" ? { ...button(k), id: `link${Date.now().toString(36)}` } : button(k)])}>
                <ButtonIcon kind={k} /> {buttonName(k, t)} <PlanTag plan={BUTTON_PLAN[k]} have={have} />
              </button>
            ))}
          </div>
        </>
      ) : <p className="mt-4 text-sm text-muted">{fill(g.buttonsFull, { n: MAX_BUTTONS })}</p>}
      <div className="mt-6 flex items-center justify-between gap-4 rounded-xl bg-paper p-4">
        <span><span className="block font-semibold">{g.bar}</span><span className="text-sm text-muted">{g.barHint}</span></span>
        <Switch on={design.bar} label={g.bar} onChange={(bar) => change((d) => ({ ...d, design: { ...d.design, bar } }))} />
      </div>
    </div>
  );
}
