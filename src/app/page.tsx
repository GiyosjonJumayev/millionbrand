import Link from "next/link";
import { WallExplorer } from "@/components/WallExplorer";
import { BrandCard } from "@/components/BrandCard";
import { inventoryStats } from "@/lib/inventory";
import { categoryCounts, featuredBrands } from "@/lib/brands";
import { PACKAGES, money, priceCents, units } from "@/lib/config";

export const dynamic = "force-dynamic";

const fmt = (n: number) => n.toLocaleString("en-US");

export default function Home() {
  const s = inventoryStats();
  const featured = featuredBrands(6);
  const cats = categoryCounts();
  const soldPct = (s.sold / s.total) * 100;

  return (
    <>
      <section className="bg-brand-900 text-white">
        <div className="wrap flex flex-wrap items-end justify-between gap-6 pb-6 pt-8">
          <div className="max-w-2xl">
            <h1 className="font-display text-[clamp(32px,5vw,52px)] font-extrabold leading-[1.05]">One wall. A million brands.</h1>
            <p className="mt-3 text-lg text-white/80">Zoom, pan and click any logo to meet the business behind it. Own a piece of the wall from {money(100)}.</p>
          </div>
          <dl className="grid grid-cols-3 gap-6 text-right">
            <div><dt className="text-sm text-white/70">Brands live</dt><dd className="font-display text-3xl font-bold">{fmt(s.brands)}</dd></div>
            <div><dt className="text-sm text-white/70">Units taken</dt><dd className="font-display text-3xl font-bold">{fmt(s.sold + s.held)}</dd></div>
            <div><dt className="text-sm text-white/70">Units free</dt><dd className="font-display text-3xl font-bold text-sun">{fmt(s.available)}</dd></div>
          </dl>
        </div>
        <div className="h-1.5 w-full bg-white/10" title={`${soldPct.toFixed(2)}% of the wall is taken`}>
          <div className="h-full bg-sun" style={{ width: `${Math.max(soldPct, 0.4)}%` }} />
        </div>
      </section>

      <section aria-label="The logo wall" className="border-b border-line">
        <WallExplorer />
      </section>

      {featured.length > 0 && (
        <section className="wrap py-14">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-3xl font-bold">Featured brands</h2>
            <Link href="/brands" className="font-semibold text-brand-600 hover:underline">Browse the directory</Link>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((b) => <BrandCard key={b.id} b={b} />)}
          </div>
        </section>
      )}

      <section className="bg-paper py-14">
        <div className="wrap">
          <h2 className="font-display text-3xl font-bold">Browse by category</h2>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {cats.map((c) => (
              <Link key={c.slug} href={`/brands?category=${c.slug}`} className="card flex items-center justify-between px-4 py-4 font-semibold hover:border-brand-200 hover:text-brand-700">
                <span>{c.name}</span><span className="text-sm font-normal text-muted">{c.n}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="wrap grid gap-10 py-16 lg:grid-cols-2">
        {[
          { t: "For visitors", steps: ["Explore the wall: drag to move, scroll or pinch to zoom.", "Search by brand, product, category or city.", "Click a logo to open the brand's page.", "Visit their website or send them a message."] },
          { t: "For businesses", steps: ["Pick a size and a free spot on the wall.", "Upload your logo and tell your story.", "Preview your placement, then pay once.", "We review it, publish it, and you track views and clicks."] },
        ].map((col) => (
          <div key={col.t}>
            <h2 className="font-display text-3xl font-bold">{col.t}</h2>
            <ol className="mt-6 space-y-4">
              {col.steps.map((s, i) => (
                <li key={s} className="flex gap-4">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 font-bold text-white">{i + 1}</span>
                  <span className="pt-1.5 text-[17px]">{s}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      <section id="pricing" className="bg-ink py-16 text-white">
        <div className="wrap">
          <div className="max-w-2xl">
            <h2 className="font-display text-[clamp(30px,4vw,44px)] font-extrabold leading-[1.05]">$1 a unit. Pay once, stay on the wall.</h2>
            <p className="mt-3 text-lg text-white/75">Every package is a block of units on the wall. Bigger blocks show your logo from further out. The price is the same per unit everywhere.</p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PACKAGES.map((p) => {
              const side = Math.min(72, 10 + Math.sqrt(units(p.w, p.h)) * 0.62 * (p.w > p.h ? 1 : 1));
              return (
                <div key={p.id} className={`flex flex-col rounded-2xl p-5 ${p.id === "business" ? "bg-brand-600" : "bg-white/5 ring-1 ring-white/10"}`}>
                  <div className="flex h-20 items-end">
                    <div className="rounded-[3px] bg-sun" style={{ width: side * (p.w / Math.max(p.w, p.h)), height: side * (p.h / Math.max(p.w, p.h)) }} />
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <h3 className="font-display text-xl font-bold">{p.name}</h3>
                    <span className="font-display text-2xl font-extrabold">{money(priceCents(p.w, p.h))}</span>
                  </div>
                  <p className="text-sm text-white/70">{fmt(units(p.w, p.h))} units · {p.w} × {p.h}</p>
                  <p className="mt-2 flex-1 text-[15px] text-white/85">{p.blurb}</p>
                  <Link href={`/advertise?pkg=${p.id}`} className={`btn mt-4 ${p.id === "business" ? "btn-sun" : "bg-white text-ink hover:bg-white/90"}`}>Choose {p.name}</Link>
                </div>
              );
            })}
            <div className="flex flex-col justify-center rounded-2xl p-5 border border-dashed border-white/30">
              <h3 className="font-display text-xl font-bold">Any size you like</h3>
              <p className="mt-2 text-[15px] text-white/80">Set your own width and height up to 200 × 200 units. Same $1 per unit.</p>
              <Link href="/advertise?pkg=free" className="btn btn-ghost mt-4 !bg-transparent !text-white">Set a custom size</Link>
            </div>
          </div>
          <p className="mt-6 text-sm text-white/60">Prices in US dollars. Taxes may apply in your country. Placements are reviewed before going live; if we can&apos;t approve yours, you get a full refund.</p>
        </div>
      </section>

      <section className="wrap grid gap-6 py-16 md:grid-cols-3">
        {[
          ["Reviewed by people", "Every logo and profile is checked before it goes live. Fake or misleading listings are removed, and anyone can report a brand."],
          ["Honest numbers", "Your dashboard shows impressions, clicks, profile views and website visits as we measure them. We never promise sales."],
          ["No double-selling", "Each unit can belong to one brand only. Your spot is held for 15 minutes while you check out."],
        ].map(([t, d]) => (
          <div key={t} className="border-t-2 border-brand-600 pt-5">
            <h3 className="font-display text-xl font-bold">{t}</h3>
            <p className="mt-2 text-[16px] text-muted">{d}</p>
          </div>
        ))}
      </section>

      <section className="bg-sun">
        <div className="wrap flex flex-wrap items-center justify-between gap-6 py-12">
          <h2 className="font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-[1.05] text-ink">{fmt(s.available)} units are still free.</h2>
          <Link href="/advertise" className="btn bg-ink px-6 text-lg text-white hover:bg-black">Claim your space</Link>
        </div>
      </section>
    </>
  );
}
