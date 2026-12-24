"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill, LOCALES, LOCALE_NAMES, type Locale } from "@/i18n/config";
import { formatPrice } from "@/lib/price";

type Tr = Partial<Record<Locale, { name?: string; description?: string }>>;
export type EditorItem = {
  id: number; kind: "product" | "service"; name: string; description: string; price: number | null; currency: string;
  price_text: string; grp: string; available: number; photo: string | null; i18n: Tr;
};
type Draft = Omit<EditorItem, "id" | "photo" | "price"> & { price: string };
type Props = {
  brandId: number; helper: boolean; slug: string; mainLang: Locale; items: EditorItem[]; limit: number; free: number; plusMax: number;
  plus: boolean; ordersOn: boolean; currency: string; currencies: readonly string[];
};

const blank = (currency: string): Draft => ({ kind: "product", name: "", description: "", price: "", currency, price_text: "", grp: "", available: 1, i18n: {} });

/** The owner's catalog: items with price, photo, group and stock, their order, and whether visitors can send order requests. */
export function CatalogEditor(p: Props) {
  const { t, lang, href } = useI18n();
  const g = t.catalog;
  const router = useRouter();
  const [items, setItems] = useState(p.items);
  const [ordersOn, setOrdersOn] = useState(p.ordersOn);
  const [edit, setEdit] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(blank(p.currency));
  const [photo, setPhoto] = useState<{ file: File | null; url: string | null; remove: boolean }>({ file: null, url: null, remove: false });
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => setItems(p.items), [p.items]);
  const api = `/api/brands/${p.brandId}/items`;
  const groups = [...new Set(items.map((i) => i.grp).filter(Boolean))];
  const others = LOCALES.filter((l) => l !== p.mainLang);
  const full = items.length >= p.limit;

  const errorOf = async (res: Response) => ((await res.json().catch(() => ({}))) as { error?: string }).error ?? g.failed;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const setTr = (l: Locale, k: "name" | "description", v: string) => setDraft((d) => ({ ...d, i18n: { ...d.i18n, [l]: { ...d.i18n[l], [k]: v } } }));

  function open(it: EditorItem | null) {
    setMsg(null);
    setConfirm(null);
    if (it) {
      setEdit(it.id);
      setDraft({ ...it, price: it.price == null ? "" : String(it.price) });
      setPhoto({ file: null, url: it.photo, remove: false });
    } else {
      setEdit("new");
      setDraft(blank(items.find((i) => i.price != null)?.currency ?? p.currency));
      setPhoto({ file: null, url: null, remove: false });
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy("save");
    setMsg(null);
    const fd = new FormData();
    fd.set("data", JSON.stringify({ ...draft, available: !!draft.available, removePhoto: photo.remove }));
    if (photo.file) fd.set("photo", photo.file);
    if (edit !== "new" && edit !== null) fd.set("id", String(edit));
    const res = await fetch(api, { method: "POST", body: fd });
    setBusy("");
    if (!res.ok) { setMsg({ ok: false, text: await errorOf(res) }); return; }
    setEdit(null);
    setMsg({ ok: true, text: g.saved });
    router.refresh();
    // The page re-reads the catalog; until then, show the change straight away.
    const { id } = await res.json();
    const local: EditorItem = { ...draft, id, price: draft.price.trim() === "" ? null : Number(draft.price.replace(/\s/g, "").replace(",", ".")), photo: photo.remove ? null : photo.url };
    setItems((list) => (list.some((i) => i.id === id) ? list.map((i) => (i.id === id ? local : i)) : [...list, local]));
  }

  async function remove(id: number) {
    setBusy(`del${id}`);
    const res = await fetch(`${api}?id=${id}`, { method: "DELETE" });
    setBusy("");
    setConfirm(null);
    if (!res.ok) { setMsg({ ok: false, text: await errorOf(res) }); return; }
    setItems((list) => list.filter((i) => i.id !== id));
    setMsg({ ok: true, text: g.deleted });
    router.refresh();
  }

  async function patch(body: object) {
    const res = await fetch(api, { method: "PATCH", body: JSON.stringify(body) });
    if (!res.ok) setMsg({ ok: false, text: await errorOf(res) });
    return res.ok;
  }

  async function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    setItems(next);
    await patch({ order: next.map((x) => x.id) });
  }

  async function toggleStock(it: EditorItem) {
    const v = it.available ? 0 : 1;
    setItems((list) => list.map((x) => (x.id === it.id ? { ...x, available: v } : x)));
    await patch({ id: it.id, available: !!v });
  }

  async function toggleOrders(v: boolean) {
    setOrdersOn(v);
    if (!(await patch({ ordersOn: v }))) setOrdersOn(!v);
  }

  async function buyPlus() {
    setBusy("plus");
    const res = await fetch(`/api/brands/${p.brandId}/upgrades`, { method: "POST", body: JSON.stringify({ kind: "plus", lang }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = j.checkoutUrl;
    else { setBusy(""); setMsg({ ok: false, text: j.error ?? g.failed }); }
  }

  function pickPhoto(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setPhoto({ file: f, url: URL.createObjectURL(f), remove: false });
  }

  const form = (
    <form onSubmit={save} className="card mt-4 space-y-4 p-5" data-testid="item-form" aria-labelledby="ci-form-title">
      <h2 id="ci-form-title" className="font-display text-xl font-bold">{edit === "new" ? g.add : g.editing}</h2>
      <div className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
        <div>
          <span className="label">{g.photo}</span>
          <button type="button" onClick={() => fileInput.current?.click()} className="grid aspect-square w-full place-items-center overflow-hidden rounded-xl border-2 border-dashed border-line bg-paper text-center text-sm text-muted hover:border-brand-500" data-testid="item-photo-btn">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {photo.url && !photo.remove ? <img src={photo.url} alt="" className="h-full w-full object-cover" /> : <span className="px-2">{g.addPhoto}</span>}
          </button>
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" aria-label={g.addPhoto} data-testid="item-photo" onChange={(e) => pickPhoto(e.target.files)} />
          {photo.url && !photo.remove && <button type="button" className="mt-1 text-sm font-semibold text-red-700 hover:underline" onClick={() => setPhoto({ file: null, url: photo.url, remove: true })}>{g.removePhoto}</button>}
          <p className="mt-1 text-xs text-muted">{g.photoHint}</p>
        </div>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
            <div>
              <label className="label" htmlFor="ci-kind">{g.kind}</label>
              <select id="ci-kind" className="input" value={draft.kind} onChange={(e) => set("kind", e.target.value as Draft["kind"])}>
                <option value="product">{g.product}</option><option value="service">{g.service}</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ci-name">{g.name}</label>
              <input id="ci-name" className="input" required minLength={2} maxLength={80} value={draft.name} onChange={(e) => set("name", e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="ci-desc">{g.description}</label>
            <textarea id="ci-desc" className="input" rows={2} maxLength={300} value={draft.description} onChange={(e) => set("description", e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
            <div>
              <label className="label" htmlFor="ci-price">{g.price}</label>
              <input id="ci-price" className="input" inputMode="decimal" placeholder={g.pricePh} value={draft.price} onChange={(e) => set("price", e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="ci-cur">{g.currency}</label>
              <select id="ci-cur" className="input" value={draft.currency} onChange={(e) => set("currency", e.target.value)}>
                {p.currencies.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ci-note">{g.priceNote}</label>
              <input id="ci-note" className="input" maxLength={40} placeholder={g.priceNotePh} value={draft.price_text} onChange={(e) => set("price_text", e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="ci-grp">{g.group}</label>
              <input id="ci-grp" className="input" list="ci-groups" maxLength={40} placeholder={g.groupPh} value={draft.grp} onChange={(e) => set("grp", e.target.value)} />
              <datalist id="ci-groups">{groups.map((x) => <option key={x} value={x} />)}</datalist>
            </div>
          </div>
          <label className="flex items-center gap-2 text-[15px]">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={!!draft.available} onChange={(e) => set("available", e.target.checked ? 1 : 0)} />
            {g.available}
          </label>
        </div>
      </div>
      <details className="rounded-xl border border-line p-4">
        <summary className="cursor-pointer font-semibold">{g.translations}</summary>
        <p className="mt-2 text-sm text-muted">{g.translationsLead}</p>
        <div className="mt-3 grid gap-3">
          {others.map((l) => (
            <div key={l} className="grid gap-2 rounded-lg bg-paper p-3 sm:grid-cols-2">
              <div className="text-sm font-semibold sm:col-span-2">{fill(g.inLang, { lang: LOCALE_NAMES[l] })}</div>
              <label className="sr-only" htmlFor={`ci-tr-${l}-name`}>{g.name}</label>
              <input id={`ci-tr-${l}-name`} lang={l} className="input" maxLength={80} placeholder={g.name} value={draft.i18n[l]?.name ?? ""} onChange={(e) => setTr(l, "name", e.target.value)} />
              <label className="sr-only" htmlFor={`ci-tr-${l}-desc`}>{g.description}</label>
              <input id={`ci-tr-${l}-desc`} lang={l} className="input" maxLength={300} placeholder={g.description} value={draft.i18n[l]?.description ?? ""} onChange={(e) => setTr(l, "description", e.target.value)} />
            </div>
          ))}
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={busy === "save"} data-testid="item-save">{busy === "save" ? g.saving : g.save}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>{g.cancel}</button>
        {msg && !msg.ok && <p role="alert" className="text-red-700">{msg.text}</p>}
      </div>
    </form>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{g.title}</h1>
          <p className="mt-2 max-w-2xl text-[17px] text-muted">{g.lead}</p>
        </div>
        <Link href={href(`/b/${p.slug}#catalog`)} className="font-semibold text-brand-600 hover:underline">{g.view}</Link>
      </div>

      <label className="card mt-6 flex items-start gap-3 p-4">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" checked={ordersOn} onChange={(e) => toggleOrders(e.target.checked)} data-testid="orders-on" />
        <span><span className="block font-semibold">{g.ordersOn}</span><span className="block text-[15px] text-muted">{g.ordersHint}</span></span>
      </label>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-muted" data-testid="item-count">{fill(g.count, { n: items.length, max: p.limit })}</p>
        {edit === null && !full && <button className="btn btn-primary" onClick={() => open(null)} data-testid="item-add">+ {g.add}</button>}
      </div>
      {msg && edit === null && <p role="status" className={`mt-3 ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
      {edit === "new" && form}

      {items.length === 0 && edit === null && <p className="card mt-4 p-6 text-center text-muted">{g.empty}</p>}
      <ul className="mt-4 space-y-3" data-testid="item-list">
        {items.map((it, i) => (
          <li key={it.id}>
            {edit === it.id ? form : (
              <div className={`card flex flex-wrap items-center gap-3 p-3 ${it.available ? "" : "opacity-70"}`} data-testid="item-row">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {it.photo ? <img src={it.photo} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" /> : <span aria-hidden="true" className="grid h-16 w-16 shrink-0 place-items-center rounded-lg bg-paper text-2xl text-muted">{it.kind === "service" ? "✦" : "▣"}</span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{it.name}</p>
                  <p className="text-sm text-muted">
                    {[it.price != null ? formatPrice(it.price, it.currency, lang) : g.ask, it.price_text, it.grp].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button type="button" onClick={() => toggleStock(it)} aria-pressed={!it.available} data-testid="item-stock"
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${it.available ? "bg-emerald-100 text-emerald-900" : "bg-paper text-muted"}`}>
                  {it.available ? g.inStock : g.soldOut}
                </button>
                <div className="flex items-center gap-1">
                  <button type="button" className="grid h-9 w-9 place-items-center rounded-full hover:bg-paper disabled:opacity-30" aria-label={`${g.up}: ${it.name}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="grid h-9 w-9 place-items-center rounded-full hover:bg-paper disabled:opacity-30" aria-label={`${g.down}: ${it.name}`} disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="btn btn-ghost !min-h-9 !px-3 text-sm" onClick={() => open(it)} data-testid="item-edit">{g.edit}</button>
                  {confirm === it.id ? (
                    <button type="button" className="btn !min-h-9 !px-3 bg-red-600 text-sm text-white hover:bg-red-700" disabled={!!busy} onClick={() => remove(it.id)} data-testid="item-delete-yes">{g.yes}</button>
                  ) : (
                    <button type="button" className="btn btn-ghost !min-h-9 !px-3 text-sm text-red-700" onClick={() => setConfirm(it.id)} data-testid="item-delete">{g.delete}</button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {full && !p.plus && (
        <section className="mt-6 rounded-2xl bg-ink p-6 text-white" data-testid="catalog-full">
          <p className="text-[17px]">{fill(g.full, { free: p.free, max: p.plusMax })}</p>
          {p.helper ? <p className="mt-3 text-white/75">{t.setup.ownerBuys}</p>
            : <button className="btn btn-sun mt-4" onClick={buyPlus} disabled={busy === "plus"}>{busy === "plus" ? g.opening : g.plusBuy}</button>}
        </section>
      )}
    </div>
  );
}
