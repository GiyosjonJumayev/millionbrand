"use client";

import { useI18n } from "@/i18n/client";
import type { Plan } from "@/lib/design";

/** Marks a choice that belongs to a paid plan the page doesn't have. */
export function PlanTag({ plan, have }: { plan: Plan | undefined; have: Plan }) {
  const rank = { free: 0, plus: 1, pro: 2 };
  if (!plan || rank[plan] <= rank[have]) return null;
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${plan === "pro" ? "bg-ink text-white" : "bg-sun text-ink"}`}>★ {plan === "pro" ? "Pro" : "Plus"}</span>;
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-brand-600" : "bg-line"}`}>
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
    </button>
  );
}

/** One choice out of a few, as a row of buttons. */
export function Choice<T extends string>({ label, value, options, onChange, names, plans, have }: {
  label: string; value: T; options: readonly T[]; onChange: (v: T) => void; names: Record<string, string>; plans?: (v: T) => Plan | undefined; have: Plan;
}) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-[15px] font-medium ${value === o ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line hover:bg-paper"}`}>
            {names[o]} <PlanTag plan={plans?.(o)} have={have} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Colours({ label, value, presets, onChange, have, own }: { label: string; value: string; presets: readonly string[]; onChange: (v: string) => void; have: Plan; own?: string }) {
  const { t } = useI18n();
  const g = t.builder;
  const custom = !!value && !presets.includes(value);
  const dot = (on: boolean) => `h-11 w-11 rounded-full border border-black/15 ${on ? "ring-3 ring-brand-500 ring-offset-2" : ""}`;
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex flex-wrap items-center gap-2.5">
        {own && <button type="button" title={g.brandColour} aria-label={g.brandColour} aria-pressed={!value} className={dot(!value)} style={{ background: own }} onClick={() => onChange("")} />}
        {presets.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={value === c} className={dot(value === c)} style={{ background: c }} onClick={() => onChange(c)} />)}
        <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-[15px] font-medium ${custom ? "border-brand-600 bg-brand-50" : "border-line"}`}>
          <input type="color" value={value || own || "#ffffff"} onChange={(e) => onChange(e.target.value)} className="h-7 w-7 cursor-pointer rounded border-0 bg-transparent p-0" />
          {g.anyColour} <PlanTag plan="plus" have={have} />
        </label>
      </div>
    </fieldset>
  );
}

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return <div><label className="label" htmlFor={id}>{label}</label>{children}{hint && <p className="mt-1 text-sm text-muted">{hint}</p>}</div>;
}
