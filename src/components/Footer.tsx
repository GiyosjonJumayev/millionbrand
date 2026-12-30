import Link from "next/link";
import { Suspense } from "react";
import { href, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict";
import { Mark } from "./Mark";
import { LangSwitch } from "./LangSwitch";
import { InstallApp } from "./InstallApp";
import { db } from "@/lib/db";
import { perWallVersion } from "@/lib/memo";

// The "fictional sample data" note only while sample brands are on the wall.
const hasSamples = () => perWallVersion("hasSamples", () => !!db().prepare("SELECT 1 FROM brands WHERE is_sample = 1 AND status = 'live' LIMIT 1").get());

export function Footer({ lang, t }: { lang: Locale; t: Dict }) {
  const h = (p: string) => href(lang, p);
  const f = t.footer;
  const cols: [string, [string, string][]][] = [
    [f.explore, [[f.wall, "/"], [f.directory, "/brands"], [t.nav.map, "/map"], [t.places.citiesTitle, "/cities"], [f.newest, "/brands?sort=new"], [t.nav.saved, "/saved"]]],
    [f.advertise, [[f.getSpot, "/advertise"], [t.nav.business, "/business"], [f.pricing, "/#pricing"], [f.dashboard, "/dashboard"], [t.nav.help, "/help"]]],
    [f.trust, [[f.rules, "/legal#rules"], [f.terms, "/legal#terms"], [f.privacy, "/legal#privacy"], [f.refunds, "/legal#refunds"]]],
  ];
  return (
    <footer className="mt-auto bg-ink text-white/80 print:hidden">
      <div className="wrap grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="flex items-center gap-2 font-display text-xl font-extrabold text-white"><Mark /> Million Brands</div>
          <p className="mt-3 max-w-xs text-[15px]">{f.about}</p>
          <div className="mt-5 w-fit"><Suspense><LangSwitch dark /></Suspense></div>
          <InstallApp />
        </div>
        {cols.map(([title, links]) => (
          <div key={title}>
            <h3 className="font-semibold text-white">{title}</h3>
            <ul className="mt-3 space-y-2 text-[15px]">
              {links.map(([label, p]) => <li key={p}><Link href={h(p)} className="hover:text-white">{label}</Link></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="wrap py-5 text-sm text-white/60">© {new Date().getFullYear()} Million Brands.{hasSamples() ? ` ${f.sample}` : ""}</div>
      </div>
    </footer>
  );
}
