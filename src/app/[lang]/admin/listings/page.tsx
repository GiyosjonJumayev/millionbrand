import Link from "next/link";
import { db } from "@/lib/db";
import { AdminNav } from "@/components/AdminNav";
import { ClaimDecision, CopyClaimLink, ListingButton, ListingImport } from "@/components/AdminListings";
import type { Claim } from "@/lib/listings";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/listings">) {
  const { t } = await langOf(props.params);
  return { title: t.listings.admin.title, robots: { index: false } };
}

const PER = 50;
type Queued = Claim & { brand: string; slug: string; city: string; listed_phone: string; listed_email: string; account: string };

export default async function Listings(props: PageProps<"/[lang]/admin/listings">) {
  const { lang, t } = await adminPage(props.params);
  const l = t.listings.admin;
  const d = db();
  const sp = await props.searchParams;
  const q = String(sp.q ?? "").trim().toLowerCase();
  const claimed = sp.status === "claimed" ? 2 : 0;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const day = (s: string) => new Date(s.replace(" ", "T") + "Z").toLocaleDateString(INTL[lang], { timeZone: "Asia/Tashkent" });

  const counts = d.prepare("SELECT COALESCE(SUM(listing = 1),0) open, COALESCE(SUM(listing = 2),0) taken FROM brands").get() as { open: number; taken: number };
  const claims = d.prepare(
    `SELECT c.*, b.name brand, b.slug, b.city, b.phone listed_phone, b.email listed_email, u.email account
     FROM brand_claims c JOIN brands b ON b.id = c.brand_id JOIN users u ON u.id = c.user_id WHERE c.status = 'pending' ORDER BY c.id LIMIT 50`
  ).all() as Queued[];
  const removals = d.prepare(
    `SELECT r.id, r.contact, r.reason, r.created_at, b.name brand, b.slug, b.phone listed_phone
     FROM listing_removals r JOIN brands b ON b.id = r.brand_id AND b.listing = 1 WHERE r.status = 'pending' ORDER BY r.id LIMIT 50`
  ).all() as { id: number; contact: string; reason: string; created_at: string; brand: string; slug: string; listed_phone: string }[];
  const batches = d.prepare(
    `SELECT l.id, l.source, l.added, l.created_at, (SELECT COUNT(*) FROM brands b WHERE b.listing_batch = l.id AND b.listing = 1) remaining
     FROM listing_batches l ORDER BY l.id DESC LIMIT 20`
  ).all() as { id: number; source: string; added: number; created_at: string; remaining: number }[];

  const where = `WHERE b.listing != 0 AND (? = '' OR ulower(b.name) LIKE ? OR ulower(b.city) LIKE ? OR b.phone LIKE ?) AND (? = 0 OR b.listing = ?)`;
  const args = [q, `%${q}%`, `%${q}%`, `%${q}%`, claimed, claimed];
  const total = (d.prepare(`SELECT COUNT(*) n FROM brands b ${where}`).get(...args) as { n: number }).n;
  const rows = d.prepare(
    `SELECT b.id, b.slug, b.name, b.city, b.phone, b.listing,
       (SELECT COALESCE(SUM(count),0) FROM analytics_events e WHERE e.brand_id = b.id AND e.type = 'profile_view') views
     FROM brands b ${where} ORDER BY b.id DESC LIMIT ${PER} OFFSET ?`
  ).all(...args, (page - 1) * PER) as { id: number; slug: string; name: string; city: string; phone: string; listing: number; views: number }[];
  const pages = Math.max(1, Math.ceil(total / PER));
  const link = (p: number) => href(lang, `/admin/listings?${new URLSearchParams({ ...(q && { q }), ...(claimed && { status: "claimed" }), page: String(p) })}#pages`);
  const phone = (p: string) => p ? <a href={`tel:${p.replace(/[^\d+]/g, "")}`} className="font-semibold text-brand-700 hover:underline">{p}</a> : <span className="text-muted">{l.noPhone}</span>;

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="listings" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{l.title}</h1>
      <p className="mt-2 max-w-3xl text-muted">{l.lead}</p>
      <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4">
        {([[l.unclaimed, counts.open], [l.claimed, counts.taken], [l.toCheck, claims.length + removals.length]] as const).map(([label, n]) => (
          <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="font-display text-3xl font-extrabold tabular-nums">{num(n, lang)}</dd></div>
        ))}
      </dl>

      <section className="mt-10" aria-labelledby="claims-title">
        <h2 id="claims-title" className="font-display text-2xl font-bold">{l.claims}</h2>
        {claims.length === 0 ? <p className="mt-2 text-muted">{l.claimsEmpty}</p> : (
          <>
            <p className="mt-1 text-muted">{l.claimsLead}</p>
            <ul className="mt-4 grid gap-4 lg:grid-cols-2">
              {claims.map((c) => (
                <li key={c.id} className="card p-5" data-testid="claim">
                  <div className="flex items-baseline justify-between gap-3">
                    <Link href={href(lang, `/b/${c.slug}`)} className="font-display text-xl font-bold hover:underline">{c.brand}</Link>
                    <span className="shrink-0 text-sm text-muted">{day(c.created_at)}</span>
                  </div>
                  <dl className="mt-3 grid gap-4 text-[15px] sm:grid-cols-2">
                    <div><dt className="text-sm text-muted">{l.onPage}</dt><dd>{phone(c.listed_phone)}</dd><dd className="break-all">{c.listed_email}</dd><dd>{c.city}</dd></div>
                    <div><dt className="text-sm text-muted">{l.inRequest}</dt><dd>{[c.name, c.role].filter(Boolean).join(", ")}</dd><dd>{c.phone}</dd><dd className="break-all">{c.account}</dd></div>
                  </dl>
                  {c.note && <p className="mt-3 whitespace-pre-line rounded-xl bg-paper p-3 text-[15px]">{c.note}</p>}
                  {c.file && <a href={`/api/admin/claims/${c.id}/file`} target="_blank" rel="noopener" className="mt-3 inline-block font-semibold text-brand-600 hover:underline">{l.openDocument}</a>}
                  <ClaimDecision id={c.id} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {removals.length > 0 && (
        <section className="mt-10" aria-labelledby="removals-title">
          <h2 id="removals-title" className="font-display text-2xl font-bold">{l.removals}</h2>
          <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
            {removals.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4" data-testid="removal">
                <div className="min-w-0 flex-1 basis-72 text-[15px]">
                  <Link href={href(lang, `/b/${r.slug}`)} className="font-semibold hover:underline">{r.brand}</Link> <span className="text-sm text-muted">{day(r.created_at)}</span>
                  <p>{l.onPage}: {phone(r.listed_phone)}. {l.inRequest}: {r.contact}</p>
                  {r.reason && <p className="mt-1 whitespace-pre-line text-ink/80">{r.reason}</p>}
                </div>
                <ListingButton body={{ action: "removal", id: r.id, decision: "remove" }} label={l.remove} danger />
                <ListingButton body={{ action: "removal", id: r.id, decision: "keep" }} label={l.keep} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10" aria-labelledby="upload-title">
        <h2 id="upload-title" className="mb-4 font-display text-2xl font-bold">{l.upload}</h2>
        <ListingImport countries={["Uzbekistan", "Kazakhstan", "Kyrgyzstan", "Turkey"]} templateHref="/api/admin/listings/template" />
      </section>

      {batches.length > 0 && (
        <section className="mt-10" aria-labelledby="batches-title">
          <h2 id="batches-title" className="font-display text-2xl font-bold">{l.uploads}</h2>
          <ul className="mt-3 divide-y divide-line text-[15px]">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2" data-testid="batch">
                <span>{fill(l.uploadRow, { date: day(b.created_at), n: num(b.added, lang), left: num(b.remaining, lang) })}</span>
                <span className="min-w-0 flex-1 break-words text-muted">{b.source}</span>
                {b.remaining > 0 && <ListingButton body={{ action: "deleteBatch", id: b.id }} label={l.deleteBatch} danger />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="pages" className="mt-10 scroll-mt-24" aria-labelledby="pages-title">
        <h2 id="pages-title" className="font-display text-2xl font-bold">{l.pages}</h2>
        <form className="mt-3 flex flex-wrap gap-2" action={href(lang, "/admin/listings")}>
          <label className="sr-only" htmlFor="lq">{l.find}</label>
          <input id="lq" name="q" defaultValue={q} placeholder={l.find} className="input max-w-sm" />
          <label className="flex items-center gap-2 px-2 text-[15px]"><input type="checkbox" name="status" value="claimed" defaultChecked={!!claimed} className="h-5 w-5 accent-brand-600" /> {l.onlyClaimed}</label>
          <button className="btn btn-ghost">{t.directory.searchLabel}</button>
        </form>
        {rows.length === 0 ? <p className="mt-4 text-muted">{l.none}</p> : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-[15px]">
              <thead className="text-sm text-muted"><tr>{l.cols.map((c, i) => <th key={i} className="py-2 pr-3">{c}</th>)}</tr></thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id} className="border-t border-line" data-testid="listing">
                    <td className="py-2 pr-3"><Link href={href(lang, `/b/${b.slug}`)} className="font-semibold hover:underline">{b.name}</Link></td>
                    <td className="pr-3">{b.city}</td>
                    <td className="whitespace-nowrap pr-3">{b.phone}</td>
                    <td className="pr-3 tabular-nums">{num(b.views, lang)}</td>
                    <td className="pr-3">{b.listing === 2 ? <span className="font-semibold text-emerald-700">{l.claimed}</span> : l.unclaimed}</td>
                    <td className="py-1">
                      <span className="flex flex-wrap gap-2">
                        {b.listing === 1 ? (
                          <>
                            <CopyClaimLink path={href(lang, `/claim/${b.slug}`)} />
                            <Link href={href(lang, `/dashboard/brand/${b.id}`)} className="btn btn-ghost !min-h-10 !px-3 !py-1.5 text-sm">{l.edit}</Link>
                            <ListingButton body={{ action: "delete", id: b.id }} label={l.delete} danger />
                          </>
                        ) : <ListingButton body={{ action: "undoClaim", id: b.id }} label={l.undo} danger title={l.undoHint} />}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {counts.taken > 0 && <p className="mt-3 text-sm text-muted">{l.undoHint}</p>}
        {pages > 1 && (
          <nav className="mt-6 flex items-center gap-3 text-[15px]">
            {page > 1 && <Link href={link(page - 1)} className="btn btn-ghost">{t.directory.prev}</Link>}
            <span className="text-muted">{fill(t.directory.page, { p: page, n: pages })}</span>
            {page < pages && <Link href={link(page + 1)} className="btn btn-ghost">{t.directory.next}</Link>}
          </nav>
        )}
      </section>
    </div>
  );
}
