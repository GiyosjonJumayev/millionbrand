import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { money } from "@/lib/config";
import { beingSetUp, lastSetup, openSetup, setupRules } from "@/lib/setups";
import { fill, href, INTL, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";
import { SetupStep } from "./SetupAdmin";

/** Above the brand tabs: tells an admin whose page this is and what to do next, and tells the owner where their set-up stands. */
export async function SetupBar({ lang, t, id }: { lang: Locale; t: Dict; id: number }) {
  const g = t.setup;
  const user = await currentUser(), brand = brandById(id);
  if (!user || !brand) return null;
  const s = openSetup(id);
  if (user.role === "admin" && brand.user_id !== user.id) return (
    <div className="bg-ink text-white" data-testid="helper-bar">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <p className="min-w-0 flex-1 basis-72 text-[15px]"><strong>{fill(s?.status === "working" ? g.barWorking : g.barAdmin, { brand: brand.name })}</strong> <span className="text-white/75">{s?.status === "working" ? g.barWorkingHint : g.barAdminHint}</span></p>
        {s && <Link href={href(lang, `/admin/setups#s${s.id}`)} className="btn bg-white/10 !min-h-10 text-white hover:bg-white/20">{g.toRequest}</Link>}
        {s && (s.status === "todo" || s.status === "working") && <SetupStep id={s.id} status={s.status} />}
      </div>
    </div>
  );
  const text = s?.status === "ready" ? g.barReady : beingSetUp(id) ? g.barBusy : "";
  if (!text) return null;
  return (
    <div className={s!.status === "ready" ? "bg-emerald-50 text-emerald-950" : "bg-brand-50"} data-testid="setup-bar">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <p className="min-w-0 flex-1 basis-72 text-[15px]">{text}</p>
        <Link href={href(lang, `/dashboard/brand/${id}/setup`)} className="btn btn-primary !min-h-10">{s!.status === "ready" ? g.check : g.open}</Link>
      </div>
    </div>
  );
}

/** "We can do this for you", for owners who haven't used it; on the dashboard card also where an open request stands. */
export function SetupOffer({ lang, t, id, card }: { lang: Locale; t: Dict; id: number; card?: boolean }) {
  const g = t.setup, r = setupRules(), last = lastSetup(id), b = brandById(id);
  if (!b || b.status === "hidden") return null;
  const open = last && last.status !== "done" && last.status !== "cancelled" ? last : undefined;
  if (last?.status === "done" || (open && !card)) return null;
  // On the dashboard only for pages that nobody has worked on yet.
  if (card && !open && (b.is_sample || b.cover_file || (b.page_rev ?? 0) > 0)) return null;
  return (
    <div className={card ? `border-b border-line px-5 py-3 ${open?.status === "ready" ? "bg-emerald-50" : "bg-brand-50"}` : "mx-auto max-w-[1500px] px-4 pt-6"} data-testid="setup-offer">
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${card ? "" : "rounded-xl bg-brand-50 px-4 py-3"}`}>
        <p className="min-w-0 flex-1 basis-64 text-[15px]">
          {open ? <><strong>{g.tab}:</strong> {g.states[open.status]}</> : <><strong>{g.offerTitle}.</strong> {r.cents ? fill(g.offerText, { price: money(r.cents, INTL[lang]) }) : g.offerFree}</>}
        </p>
        <Link href={href(lang, `/dashboard/brand/${id}/setup`)} className={`btn !min-h-10 ${open?.status === "ready" ? "btn-primary" : "btn-ghost"}`}>{open?.status === "ready" ? g.check : open ? g.open : g.offerBtn}</Link>
      </div>
    </div>
  );
}
