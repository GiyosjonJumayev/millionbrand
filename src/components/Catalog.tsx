"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatPrice } from "@/lib/price";

export type ShopItem = {
  id: number; kind: "product" | "service"; name: string; description: string; price: number | null; currency: string;
  price_text: string; grp: string; available: boolean; photo: string | null;
};

/**
 * The brand's products and prices for visitors. When the owner takes order requests, visitors add items,
 * leave a name and phone, and send; the request reaches the owner at once. The choice is kept on this device.
 */
export function Catalog({ brandId, brand, items, orders }: { brandId: number; brand: string; items: ShopItem[]; orders: boolean }) {
  const { t, lang } = useI18n();
  const g = t.catalog;
  const key = `mb_cart_${brandId}`;
  const [grp, setGrp] = useState("");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [form, setForm] = useState({ name: "", phone: "", note: "", company_site: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState("");
  const [show, setShow] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  // Restore the order from this device, keeping only items that can still be ordered.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, number>;
      const ok = new Set(items.filter((i) => i.available).map((i) => i.id));
      setCart(Object.fromEntries(Object.entries(saved).filter(([id, n]) => ok.has(Number(id)) && n > 0 && n < 100)));
    } catch { /* a broken saved order is simply dropped */ }
  }, [key, items]);
  useEffect(() => { if (show && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [show]);
  const save = (c: Record<number, number>) => {
    setCart(c);
    try { localStorage.setItem(key, JSON.stringify(c)); } catch { /* private mode */ }
  };
  const add = (id: number, d: number) => {
    const n = Math.max(0, Math.min(99, (cart[id] ?? 0) + d));
    const c = { ...cart };
    if (n) c[id] = n; else delete c[id];
    save(c);
  };

  const groups = useMemo(() => [...new Set(items.map((i) => i.grp).filter(Boolean))], [items]);
  const shown = grp ? items.filter((i) => i.grp === grp) : items;
  const lines = items.filter((i) => cart[i.id]).map((i) => ({ ...i, qty: cart[i.id] }));
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const priced = lines.length > 0 && lines.every((l) => l.price != null && l.currency === lines[0].currency);
  const total = priced ? formatPrice(lines.reduce((a, l) => a + l.price! * l.qty, 0), lines[0].currency, lang) : null;
  const price = (i: ShopItem) => (i.price != null ? formatPrice(i.price, i.currency, lang) : g.ask);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setState("sending");
    const res = await fetch(`/api/brands/${brandId}/order`, {
      method: "POST",
      body: JSON.stringify({ ...form, lang, items: lines.map((l) => ({ id: l.id, qty: l.qty })) }),
    });
    if (res.ok) { setState("sent"); save({}); return; }
    setState("idle");
    setErr(((await res.json().catch(() => ({}))) as { error?: string }).error ?? g.failed);
  }

  const stepper = (i: ShopItem, big = false) => (
    <div className={`flex items-center gap-1 ${big ? "" : "rounded-full bg-paper p-0.5"}`}>
      <button type="button" className="grid h-9 w-9 place-items-center rounded-full bg-white text-lg font-bold shadow-sm hover:bg-brand-50" aria-label={`${g.less}: ${i.name}`} onClick={() => add(i.id, -1)}>−</button>
      <span className="w-7 text-center font-semibold tabular-nums" aria-label={fill(g.qty, { name: i.name })}>{cart[i.id]}</span>
      <button type="button" className="grid h-9 w-9 place-items-center rounded-full bg-white text-lg font-bold shadow-sm hover:bg-brand-50" aria-label={`${g.more}: ${i.name}`} onClick={() => add(i.id, 1)}>+</button>
    </div>
  );

  return (
    <section id="catalog" className="mt-10 scroll-mt-24" aria-labelledby="catalog-title" data-testid="catalog">
      <h2 id="catalog-title" className="font-display text-2xl font-bold">{g.heading}</h2>
      {groups.length > 1 && (
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="toolbar" aria-label={g.group}>
          {["", ...groups].map((x) => (
            <button key={x || "all"} type="button" aria-pressed={grp === x} onClick={() => setGrp(x)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium ${grp === x ? "border-ink bg-ink text-white" : "border-line bg-white hover:bg-paper"}`}>
              {x || g.all}
            </button>
          ))}
        </div>
      )}
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="shop-list">
        {shown.map((i) => (
          <li key={i.id} className={`card flex gap-3 p-3 ${i.available ? "" : "opacity-75"}`} data-testid="shop-item">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {i.photo ? <img src={i.photo} alt="" loading="lazy" width={96} height={96} className="h-24 w-24 shrink-0 rounded-xl object-cover" />
              : <span aria-hidden="true" className="grid h-24 w-24 shrink-0 place-items-center rounded-xl bg-paper font-display text-4xl font-bold text-ink/30">{i.name.trim().charAt(0).toUpperCase() || "•"}</span>}
            <div className="flex min-w-0 flex-1 flex-col">
              <h3 className="font-semibold leading-snug">{i.name}</h3>
              {i.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{i.description}</p>}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                <span>
                  <span className="font-bold text-brand-700" data-testid="shop-price">{price(i)}</span>
                  {i.price_text && <span className="ml-1 text-sm text-muted">{i.price_text}</span>}
                </span>
                {!i.available ? <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-muted">{g.soldOut}</span>
                  : orders && (cart[i.id] ? stepper(i) : (
                    <button type="button" className="btn btn-primary !min-h-9 !px-4 text-sm" onClick={() => add(i.id, 1)} data-testid="shop-add">{g.addToOrder}</button>
                  ))}
              </div>
            </div>
          </li>
        ))}
      </ul>

      {orders && count > 0 && state !== "sent" && (
        <div className="sticky bottom-3 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-xl" data-testid="order-bar">
          <span className="font-semibold">{fill(g.bar, { n: count })}{total && <span className="ml-2 text-sun">{total}</span>}</span>
          <button type="button" className="btn btn-sun !min-h-10" onClick={() => { setErr(""); setShow(true); }} data-testid="order-review">{g.review}</button>
        </div>
      )}

      {orders && <dialog ref={dialog} onClose={() => setShow(false)} className="m-auto w-[min(560px,calc(100vw-24px))] rounded-2xl p-0 backdrop:bg-ink/60" aria-labelledby="order-title" data-testid="order-dialog">
        {!show ? null : state === "sent" ? (
          <div className="p-6 text-center" role="status">
            <p className="text-4xl" aria-hidden="true">✓</p>
            <h3 id="order-title" className="mt-2 font-display text-2xl font-bold">{g.sentTitle}</h3>
            <p className="mt-2 text-muted">{fill(g.sentBody, { brand })}</p>
            <button type="button" className="btn btn-primary mt-5" onClick={() => { dialog.current?.close(); setState("idle"); }}>{g.close}</button>
          </div>
        ) : (
          <form onSubmit={send} className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <h3 id="order-title" className="font-display text-2xl font-bold">{g.formTitle}</h3>
              <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-paper" aria-label={g.close} onClick={() => dialog.current?.close()}>✕</button>
            </div>
            <p className="mt-1 text-[15px] text-muted">{fill(g.formLead, { brand })}</p>
            <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
              {lines.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{l.name}</span><span className="text-sm text-muted">{price(l)}</span></span>
                  {stepper(l, true)}
                </li>
              ))}
            </ul>
            <p className="mt-3 flex justify-between font-semibold"><span>{g.total}</span><span data-testid="order-total">{total ?? <span className="font-normal text-muted">{g.noTotal}</span>}</span></p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="or-name">{g.yourName}</label>
                <input id="or-name" className="input" required minLength={2} maxLength={80} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="or-phone">{g.phone}</label>
                <input id="or-phone" className="input" required type="tel" inputMode="tel" autoComplete="tel" maxLength={40} placeholder="+998 90 123 45 67" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <div className="mt-3">
              <label className="label" htmlFor="or-note">{g.note}</label>
              <textarea id="or-note" className="input" rows={2} maxLength={500} placeholder={g.notePh} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </div>
            {/* Left empty by people; bots fill it in. */}
            <input type="text" name="company_site" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={form.company_site} onChange={(e) => setForm({ ...form, company_site: e.target.value })} />
            {err && <p role="alert" className="mt-3 text-red-700">{err}</p>}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <button type="button" className="text-sm font-semibold text-muted hover:underline" onClick={() => { save({}); dialog.current?.close(); }}>{g.clear}</button>
              <button className="btn btn-primary" disabled={state === "sending" || !lines.length} data-testid="order-send">{state === "sending" ? g.sending : g.send}</button>
            </div>
          </form>
        )}
      </dialog>}
    </section>
  );
}
