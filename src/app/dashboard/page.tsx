import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { analyticsFor, logoUrl, placementsFor, type Brand } from "@/lib/brands";
import { releaseExpired } from "@/lib/inventory";
import { money } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

const STATUS: Record<string, [string, string]> = {
  reserved: ["Awaiting payment", "bg-sun/30 text-ink"],
  in_review: ["In review", "bg-brand-100 text-brand-700"],
  live: ["Live", "bg-emerald-100 text-emerald-800"],
  rejected: ["Not approved, refunded", "bg-red-100 text-red-800"],
};

const fmt = (n: number) => n.toLocaleString("en-US");

export default async function Dashboard(props: PageProps<"/dashboard">) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  releaseExpired();
  const sp = await props.searchParams;
  const brands = db().prepare("SELECT * FROM brands WHERE user_id = ? ORDER BY id DESC").all(user.id) as Brand[];
  const orders = db().prepare(
    `SELECT o.*, b.name brand, p.w, p.h FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 50`
  ).all(user.id) as { id: number; status: string; amount_cents: number; units: number; created_at: string; brand: string; w: number; h: number }[];

  return (
    <div className="wrap py-10">
      {sp.paid && (
        <div role="status" className="mb-6 rounded-2xl bg-emerald-50 p-5 text-emerald-900">
          <p className="font-semibold">Payment received. Thank you!</p>
          <p className="text-[15px]">Your placement is now in review. We&apos;ll publish it as soon as it&apos;s approved, usually within one working day.</p>
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">Your brands</h1>
          <p className="mt-1 text-muted">Signed in as {user.email}</p>
        </div>
        <Link href="/advertise" className="btn btn-primary">Buy more space</Link>
      </div>

      {brands.length === 0 && (
        <div className="mt-8 rounded-2xl bg-paper p-10 text-center">
          <h2 className="font-display text-2xl font-bold">You don&apos;t have a brand on the wall yet</h2>
          <p className="mt-2 text-muted">Pick a spot, upload your logo and you&apos;re in review in minutes.</p>
          <Link href="/advertise" className="btn btn-primary mt-5">Get your spot</Link>
        </div>
      )}

      <div className="mt-8 space-y-6">
        {brands.map((b) => {
          const a = analyticsFor(b.id);
          const max = Math.max(1, ...a.days.map((d) => d.impression));
          const spots = placementsFor(b.id);
          const ctr = a.totals.impression ? (a.totals.wall_click / a.totals.impression) * 100 : 0;
          return (
            <section key={b.id} className="card overflow-hidden">
              <div className="flex flex-wrap items-center gap-4 border-b border-line p-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl(b)} alt="" className="h-14 w-14 rounded-xl border border-line object-contain" />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-xl font-bold">{b.name}</h2>
                  <p className="text-sm text-muted">{b.status === "live" ? "Public page is live" : "Page is private until a placement is approved"}</p>
                </div>
                <Link href={`/b/${b.slug}`} className="btn btn-ghost">View page</Link>
                <Link href={`/dashboard/brand/${b.id}`} className="btn btn-ghost">Edit profile</Link>
              </div>
              <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="min-w-0">
                  <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {[["Impressions", a.totals.impression], ["Wall clicks", a.totals.wall_click], ["Profile views", a.totals.profile_view], ["Website visits", a.totals.website_click]].map(([l, n]) => (
                      <div key={l as string}><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold">{fmt(n as number)}</dd></div>
                    ))}
                  </dl>
                  <p className="mt-1 text-sm text-muted">Last 30 days · click rate {ctr.toFixed(1)}%{b.is_sample ? " · sample numbers" : ""}</p>
                  {a.totals.impression === 0 ? (
                    <p className="mt-4 grid h-28 place-items-center rounded-xl bg-paper text-[15px] text-muted">Numbers appear here once your logo is live on the wall.</p>
                  ) : (
                  <div className="mt-4 flex h-28 items-end gap-[3px]" aria-label="Daily impressions, last 30 days" role="img">
                    {a.days.map((d) => {
                      const v = d.impression;
                      return <div key={d.day} title={`${d.day}: ${fmt(v)} impressions`} className="flex-1 rounded-t bg-brand-500/80 hover:bg-brand-700" style={{ height: `${Math.max(2, (v / max) * 100)}%` }} />;
                    })}
                  </div>
                  )}
                </div>
                <div>
                  <h3 className="font-semibold">Placements</h3>
                  {spots.length === 0 && <p className="mt-2 text-[15px] text-muted">No placements yet.</p>}
                  <ul className="mt-2 space-y-2">
                    {spots.map((p) => {
                      const [label, cls] = STATUS[p.status] ?? [p.status, "bg-paper"];
                      return (
                        <li key={p.id} className="flex items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2 text-[15px]">
                          <span>{p.w} × {p.h} at ({p.x}, {p.y})</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {orders.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-2xl font-bold">Orders and receipts</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[15px]">
              <thead className="text-sm text-muted"><tr><th className="py-2">Order</th><th>Date</th><th>Brand</th><th>Size</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="border-t border-line">
                    <td className="py-3">#{o.id}</td>
                    <td>{o.created_at.slice(0, 10)}</td>
                    <td>{o.brand}</td>
                    <td>{o.w} × {o.h}</td>
                    <td>{money(o.amount_cents)}</td>
                    <td>{o.status === "pending" ? <Link href={`/checkout/${o.id}`} className="font-semibold text-brand-600 hover:underline">Finish payment</Link> : o.status[0].toUpperCase() + o.status.slice(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
