"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BrandForm, emptyBrand, type BrandDraft } from "./BrandForm";
import { CopyField } from "./CopyField";
import { LogoWall, type Rect, type WallHandle } from "./LogoWall";
import { FREE_SPOT_MAX_SIDE as MAX, PACKAGES } from "@/lib/config";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

type Choice = { id: number; name: string; slug: string; owner: string; logo: string };
const SIZES = PACKAGES.filter((p) => p.w <= MAX && p.h <= MAX);

async function send(url: string, method: string, body?: BodyInit) {
  const res = await fetch(url, { method, body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status });
  return json;
}

/** The private link that passes a brand page to its real owner, ready to copy into a chat. */
function HandoverLink({ id, token }: { id: string; token: string }) {
  const { t, href } = useI18n();
  return (
    <div className="w-full">
      <p className="mb-2 text-[15px]">{t.gifts.linkLead}</p>
      <CopyField id={id} label={t.gifts.link} value={`${window.location.origin}${href(`/handover/${token}`)}`} />
    </div>
  );
}

/** Admin form: enter or pick a business, choose a spot of 10 × 10 at most, and publish it without payment. */
export function GiveSpot({ brands }: { brands: Choice[] }) {
  const router = useRouter();
  const { lang, t, href } = useI18n();
  const g = t.gifts, a = t.advertise;
  const wall = useRef<WallHandle>(null);
  const top = useRef<HTMLHeadingElement>(null);
  const [brandId, setBrandId] = useState<number | "new">("new");
  const [draft, setDraft] = useState<BrandDraft>(() => emptyBrand(lang));
  const [logo, setLogo] = useState<{ file: File | null; url: string | null }>({ file: null, url: null });
  const [size, setSize] = useState({ w: MAX, h: MAX });
  const [sel, setSel] = useState<{ r: Rect; free: boolean } | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ name: string; token: string | null } | null>(null);
  // A brand saved just before its spot was refused: use it on the next try instead of making a second one.
  const saved = useRef<number | null>(null);

  const existing = brands.find((b) => b.id === brandId);
  const resize = (s: { w: number; h: number }) => { setSize(s); setSel(null); };

  async function findSpot() {
    setError("");
    try {
      const r = (await send(`/api/wall/suggest?w=${size.w}&h=${size.h}`, "GET")) as Rect;
      setSel({ r, free: true });
      wall.current?.flyTo(r);
    } catch (e) { setError((e as Error).message); }
  }

  async function give() {
    setError("");
    if (!existing) {
      if (!logo.file) return setError(a.needLogo);
      if (draft.name.trim().length < 2) return setError(a.needName);
      if (!draft.category) return setError(a.needCategory);
      if (!draft.rights_confirmed) return setError(a.needRights);
    }
    if (!sel) return setError(a.needSpot);
    if (!sel.free) return setError(a.pickWhite);
    setBusy(true);
    try {
      let id = existing?.id ?? saved.current;
      if (!id) {
        const fd = new FormData();
        fd.set("data", JSON.stringify(draft));
        fd.set("logo", logo.file!);
        id = saved.current = (await send("/api/brands", "POST", fd)).id as number;
      }
      const r = await send("/api/admin/gifts", "POST", JSON.stringify({ brandId: id, ...sel.r, note }));
      setDone({ name: existing?.name ?? draft.name, token: r.token });
      saved.current = null;
      setBrandId("new"); setDraft(emptyBrand(lang)); setLogo({ file: null, url: null }); setSel(null); setNote("");
      wall.current?.reload();
      router.refresh();
      top.current?.scrollIntoView({ block: "start" });
    } catch (e) {
      if ((e as { status?: number }).status === 409) { setSel(null); wall.current?.reload(); }
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <section className="mt-12" aria-labelledby="give-title">
      <h2 id="give-title" ref={top} className="scroll-mt-24 font-display text-2xl font-bold">{g.give}</h2>
      {done && (
        <div role="status" className="mt-4 max-w-3xl rounded-2xl bg-emerald-50 p-5 text-emerald-900" data-testid="gift-done">
          <p className="mb-2 text-lg font-semibold">{fill(g.done, { name: done.name })}</p>
          {done.token && <HandoverLink id="new-link" token={done.token} />}
        </div>
      )}

      <h3 className="mt-6 font-display text-xl font-bold">{g.business}</h3>
      <div className="mt-3 max-w-3xl">
        {brands.length > 0 && (
          <div className="mb-6">
            <label className="label" htmlFor="gift-brand">{a.which}</label>
            <select id="gift-brand" className="input" value={String(brandId)} onChange={(e) => setBrandId(e.target.value === "new" ? "new" : Number(e.target.value))}>
              <option value="new">{a.newBrand}</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name} · {b.owner}</option>)}
            </select>
            {existing && <a href={href(`/b/${existing.slug}`)} target="_blank" className="mt-2 inline-block font-semibold text-brand-600 hover:underline">{g.seePage}</a>}
          </div>
        )}
        {!existing && <BrandForm value={draft} onChange={setDraft} logoPreview={logo.url} onLogo={(file, url) => setLogo({ file, url })} logoRequired />}
      </div>

      <h3 className="mt-10 font-display text-xl font-bold">{g.spot}</h3>
      <div className="mt-3 grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {SIZES.map((p) => {
              const on = size.w === p.w && size.h === p.h;
              return (
                <button key={p.id} type="button" aria-pressed={on} onClick={() => resize({ w: p.w, h: p.h })}
                  className={`rounded-xl border p-3 text-left font-semibold ${on ? "border-brand-600 bg-brand-50 ring-2 ring-brand-600" : "border-line hover:border-brand-200"}`}>{p.w} × {p.h}</button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(["w", "h"] as const).map((k) => (
              <div key={k}>
                <label className="label" htmlFor={`gift-${k}`}>{k === "w" ? a.width : a.height}</label>
                <input id={`gift-${k}`} type="number" min={1} max={MAX} className="input" value={size[k]}
                  onChange={(e) => resize({ ...size, [k]: Math.max(1, Math.min(MAX, Math.round(Number(e.target.value) || 1))) })} />
              </div>
            ))}
          </div>
          <p className="text-[15px] text-muted">{g.limit}</p>
          <button type="button" className="btn btn-ghost w-full" onClick={findSpot}>{a.findSpot}</button>
          {sel && <p className={`text-[15px] ${sel.free ? "text-emerald-800" : "text-red-700"}`} data-testid="gift-spot">{sel.free ? fill(a.chosen, { x: sel.r.x, y: sel.r.y }) : a.overlaps}</p>}
          <div>
            <label className="label" htmlFor="gift-note">{g.note}</label>
            <input id="gift-note" className="input" maxLength={200} placeholder={g.notePh} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-[15px] text-red-700">{error}</p>}
          <button type="button" disabled={busy} className="btn btn-primary w-full" data-testid="gift-give" onClick={give}>{busy ? t.auth.wait : g.publish}</button>
        </div>
        <LogoWall ref={wall} mode="select" size={size} selection={sel?.r ?? null} previewLogo={existing?.logo ?? logo.url}
          onSelect={(r, free) => { setSel({ r, free }); setError(""); }}
          className="h-[60vh] min-h-[420px] rounded-2xl border border-line bg-paper" initialSpan={160} />
      </div>
    </section>
  );
}

/** A new hand-over link, and taking the spot back (asks once more first). */
export function GiftActions({ id, name, canHandOver }: { id: number; name: string; canHandOver: boolean }) {
  const router = useRouter();
  const { t } = useI18n();
  const g = t.gifts;
  const [token, setToken] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const act = async (method: "POST" | "DELETE") => {
    setBusy(true); setError("");
    try {
      const r = await send(`/api/admin/gifts/${id}`, method);
      if (method === "POST") setToken(r.token);
      else router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {sure ? (
          <>
            <button disabled={busy} className="btn btn-ghost !text-red-700" onClick={() => act("DELETE")}>{fill(g.takeBackSure, { name })}</button>
            <button disabled={busy} className="btn btn-ghost" onClick={() => setSure(false)}>{t.account.cancel}</button>
          </>
        ) : (
          <>
            {canHandOver && <button disabled={busy} className="btn btn-ghost" onClick={() => act("POST")}>{g.newLink}</button>}
            <button className="btn btn-ghost !text-red-700" onClick={() => setSure(true)}>{g.takeBack}</button>
          </>
        )}
      </div>
      {token && <HandoverLink id={`link-${id}`} token={token} />}
      {error && <p role="alert" className="w-full text-[15px] text-red-700">{error}</p>}
    </>
  );
}

/** The owner's button on the hand-over page. */
export function AcceptHandover({ token }: { token: string }) {
  const { t, href } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accept = async () => {
    setBusy(true); setError("");
    try {
      await send("/api/handover", "POST", JSON.stringify({ token }));
      window.location.href = href("/dashboard");
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <>
      <button disabled={busy} className="btn btn-primary w-full" data-testid="accept-handover" onClick={accept}>{busy ? t.auth.wait : t.gifts.accept}</button>
      {error && <p role="alert" className="mt-3 text-[15px] text-red-700">{error}</p>}
    </>
  );
}
