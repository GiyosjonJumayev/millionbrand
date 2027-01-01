"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";
import { LangSwitch } from "./LangSwitch";
import { Mark } from "./Mark";
import { SignOut } from "./SignOut";

const ICONS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", chart: "M5 20V10M12 20V4M19 20v-7", bag: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0",
  horn: "M4 10v4h3l8 5V5l-8 5zM18 9a4 4 0 0 1 0 6", people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 5a3 3 0 0 1 0 6M18 14c2 .8 3 3 3 6",
  plus: "M12 5v14M5 12h14", card: "M3 6h18v12H3zM3 10h18M7 15h4", gift: "M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-5 0-5-4-2.5-4S12 7 12 7zm0 0c5 0 5-4 2.5-4S12 7 12 7z",
  mail: "M3 6h18v12H3zM3 7l9 7 9-7", lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3", help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.300c-.7.3-1 .8-1 1.700M12 17v.01",
  check: "M5 4h14v16H5zM9 12l2 2 4-4", grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", wrench: "M14 6a4 4 0 0 1 5 5l-9 9-3-3 9-9M4 20l3-3",
  list: "M8 6h12M8 12h12M8 18h12M4 6v.01M4 12v.01M4 18v.01", globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", bell: "M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
} as const;
export type IconName = keyof typeof ICONS;

/** `brand`: a page of whichever brand is open now, or the first one. `also`: other addresses where this item is the open one. */
export type NavItem = { icon: IconName; label: string; path: string; brand?: boolean; also?: string[]; badge?: number; testid?: string };
export type NavGroup = { title?: string; items: NavItem[] };
export type NavBrand = { id: number; name: string; logo: string };

/** The frame of a dashboard: its own menu on the left (a button on phones), without the public site's header and footer. */
export function ConsoleShell({ kind, area, who, words, groups, brands = [], children }: {
  kind: "owner" | "admin"; area: string; who: string; words: { menu: string; close: string; site: string; brands: string };
  groups: NavGroup[]; brands?: NavBrand[]; children: React.ReactNode;
}) {
  const { t, href } = useI18n();
  const path = (usePathname() ?? "").replace(/^\/\w\w(?=\/|$)/, "");
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  const dark = kind === "admin", root = dark ? "/admin" : "/dashboard";
  const openId = Number(/^\/dashboard\/brand\/(\d+)/.exec(path)?.[1]) || brands[0]?.id;
  const to = (i: NavItem) => (i.brand ? `/dashboard/brand/${openId}${i.path}` : i.path);
  const under = (p: string) => path === p || (p !== root && path.startsWith(p + "/"));
  const items = groups.flatMap((g) => g.items);
  // The longest matching address wins, so a brand's statistics don't also light up "Edit my page".
  const score = (i: NavItem) => Math.max(0, ...[to(i), ...(i.also ?? []).map((a) => (i.brand ? `/dashboard/brand/${openId}${a}` : a))].filter(under).map((p) => p.length));
  const best = Math.max(0, ...items.map(score));
  const active = best ? items.find((i) => score(i) === best) : undefined;
  const quiet = dark ? "text-white/60" : "text-muted";

  return (
    <div className="min-h-dvh xl:grid xl:grid-cols-[264px_minmax(0,1fr)]" data-testid={`${kind}-console`}>
      <div className={`flex h-14 items-center gap-3 border-b px-4 xl:hidden print:hidden ${dark ? "border-white/10 bg-ink text-white" : "border-line bg-white"}`}>
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="console-menu" className="-ml-2 grid h-11 w-11 place-items-center rounded-xl" aria-label={words.menu} data-testid="console-menu-button">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <Link href={href(root)} className="flex min-w-0 items-center gap-2 font-display font-bold"><Mark /><span className="truncate">{area}</span></Link>
      </div>

      {open && <div className="fixed inset-0 z-40 bg-black/50 xl:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside id="console-menu" className={`${open ? "fixed inset-y-0 left-0 z-50 flex w-[min(300px,86vw)]" : "hidden"} flex-col overflow-y-auto border-r xl:sticky xl:top-0 xl:z-10 xl:flex xl:h-dvh xl:w-auto print:hidden ${dark ? "border-white/10 bg-ink text-white" : "border-line bg-paper"}`}>
        <div className="flex items-start justify-between gap-2 px-5 pb-2 pt-5">
          <Link href={href(root)} className="min-w-0">
            <span className="flex items-center gap-2 font-display text-lg font-extrabold"><Mark /> Million Brands</span>
            <span className={`mt-0.5 block text-sm ${quiet}`}>{area}</span>
          </Link>
          <button type="button" onClick={() => setOpen(false)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl xl:hidden" aria-label={words.close}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <nav className="flex-1 px-3 pb-4" aria-label={area}>
          {brands.length > 1 && (
            <div className="mt-3">
              <p className={`px-3 pb-1 text-xs font-semibold ${quiet}`}>{words.brands}</p>
              <ul className="max-h-56 overflow-y-auto">
                {brands.map((b) => (
                  <li key={b.id}>
                    <Link href={href(`/dashboard/brand/${b.id}/stats`)} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] ${b.id === openId ? "font-semibold" : quiet} hover:bg-white`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={b.logo} alt="" className="h-7 w-7 rounded-md border border-line bg-white object-contain" />
                      <span className="min-w-0 flex-1 truncate">{b.name}</span>
                      {b.id === openId && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand-600" />}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {groups.map((g, k) => (
            <div key={k} className="mt-3">
              {g.title && <p className={`px-3 pb-1 text-xs font-semibold ${quiet}`}>{g.title}</p>}
              <ul className="space-y-0.5">
                {g.items.map((i) => {
                  const on = i === active;
                  return (
                    <li key={i.path + i.label}>
                      <Link href={href(to(i))} aria-current={on ? "page" : undefined}
                        className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium ${on ? (dark ? "bg-white text-ink" : "bg-brand-600 text-white") : dark ? "text-white/85 hover:bg-white/10" : "text-ink hover:bg-white"}`}>
                        <svg className="shrink-0" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[i.icon]} /></svg>
                        <span className="min-w-0 flex-1">{i.label}</span>
                        {!!i.badge && <span className="rounded-full bg-sun px-2 py-0.5 text-xs font-bold text-ink" data-testid={i.testid}>{i.badge}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className={`space-y-2 border-t px-5 py-4 text-[15px] ${dark ? "border-white/10" : "border-line"}`}>
          <p className={`truncate text-sm ${quiet}`} title={who}>{who}</p>
          <Suspense><LangSwitch dark={dark} /></Suspense>
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <Link href={href("/")} className="inline-flex min-h-11 items-center font-semibold hover:underline">{words.site}</Link>
            <SignOut className="min-h-11 font-semibold hover:underline" label={t.nav.signOut} />
          </div>
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
