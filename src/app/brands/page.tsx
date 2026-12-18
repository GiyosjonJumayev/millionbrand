import type { Metadata } from "next";
import Link from "next/link";
import { BrandCard } from "@/components/BrandCard";
import { categoryCounts, countries, searchBrands } from "@/lib/brands";
import { categoryName } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Brand directory" };

const PER = 24;

export default async function Directory(props: PageProps<"/brands">) {
  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q), category = one(sp.category), country = one(sp.country);
  const sort = (one(sp.sort) || "size") as "size" | "new" | "name";
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const { rows, total } = searchBrands({ q, category, country, sort, limit: PER, offset: (page - 1) * PER });
  const cats = categoryCounts();
  const pages = Math.ceil(total / PER);
  const link = (o: Record<string, string | number>) => {
    const p = new URLSearchParams(Object.entries({ q, category, country, sort, page: 1, ...o }).filter(([, v]) => v !== "" && v !== 1 && v !== "size").map(([k, v]) => [k, String(v)]));
    return `/brands${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">
        {category ? categoryName(category) : q ? `Results for “${q}”` : "Brand directory"}
      </h1>
      <p className="mt-2 text-muted">{total.toLocaleString()} {total === 1 ? "brand" : "brands"}</p>

      <form action="/brands" className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_180px_auto]">
        <div><label htmlFor="dq" className="sr-only">Search</label><input id="dq" name="q" defaultValue={q} placeholder="Brand, product, service or city" className="input" /></div>
        <div>
          <label htmlFor="dc" className="sr-only">Country</label>
          <select id="dc" name="country" defaultValue={country} className="input">
            <option value="">All countries</option>
            {countries().map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ds" className="sr-only">Sort</label>
          <select id="ds" name="sort" defaultValue={sort} className="input">
            <option value="size">Biggest on the wall</option>
            <option value="new">Newest</option>
            <option value="name">A to Z</option>
          </select>
        </div>
        {category && <input type="hidden" name="category" value={category} />}
        <button className="btn btn-primary">Search</button>
      </form>

      <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
        <Link href={link({ category: "" })} className={`shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium ${!category ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`}>All</Link>
        {cats.filter((c) => c.n > 0).map((c) => (
          <Link key={c.slug} href={link({ category: c.slug })} className={`shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium ${category === c.slug ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`}>
            {c.name} <span className="opacity-70">{c.n}</span>
          </Link>
        ))}
      </div>

      {rows.length ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{rows.map((b) => <BrandCard key={b.id} b={b} />)}</div>
      ) : (
        <div className="mt-10 rounded-2xl bg-paper p-10 text-center">
          <h2 className="font-display text-2xl font-bold">No brands match yet</h2>
          <p className="mt-2 text-muted">Try a shorter search, or be the first {category ? categoryName(category).toLowerCase() : ""} brand on the wall.</p>
          <Link href="/advertise" className="btn btn-primary mt-5">Get your spot</Link>
        </div>
      )}

      {pages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pages">
          {page > 1 && <Link className="btn btn-ghost" href={link({ page: page - 1 })}>Previous</Link>}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages && <Link className="btn btn-ghost" href={link({ page: page + 1 })}>Next</Link>}
        </nav>
      )}
    </div>
  );
}
