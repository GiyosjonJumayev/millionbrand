import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { releaseExpired } from "@/lib/inventory";
import { money } from "@/lib/config";
import { provider } from "@/lib/payments";
import { DemoPay } from "@/components/DemoPay";

export const dynamic = "force-dynamic";
export const metadata = { title: "Checkout" };

export default async function Checkout(props: PageProps<"/checkout/[id]">) {
  const user = await currentUser();
  const id = Number((await props.params).id);
  if (!user) redirect(`/login?next=/checkout/${id}`);
  releaseExpired();
  const o = db().prepare(
    `SELECT o.*, p.x, p.y, p.w, p.h, p.expires_at, b.name brand FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.id = ? AND o.user_id = ?`
  ).get(id, user.id) as { id: number; status: string; amount_cents: number; units: number; x: number; y: number; w: number; h: number; expires_at: string; brand: string } | undefined;
  if (!o) notFound();

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">Checkout</h1>
      <div className="card mt-6 p-5">
        <dl className="space-y-2 text-[15px]">
          <div className="flex justify-between"><dt className="text-muted">Brand</dt><dd className="font-semibold">{o.brand}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Placement</dt><dd>{o.w} × {o.h} at ({o.x}, {o.y})</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Units</dt><dd>{o.units.toLocaleString()}</dd></div>
          <div className="flex justify-between border-t border-line pt-3 text-lg font-bold"><dt>Total</dt><dd>{money(o.amount_cents)} USD</dd></div>
        </dl>
      </div>
      {o.status === "pending" && provider === "demo" && <DemoPay orderId={o.id} amount={money(o.amount_cents)} expiresAt={o.expires_at} />}
      {o.status === "paid" && <Done text="Payment received. Your placement is waiting for review." />}
      {o.status === "expired" && <Done text="Your 15-minute hold ran out and the spot was released." cta />}
      {o.status === "cancelled" && <Done text="This order was cancelled." cta />}
      {o.status === "refunded" && <Done text="This order was refunded." />}
    </div>
  );
}

function Done({ text, cta }: { text: string; cta?: boolean }) {
  return (
    <div className="mt-6 rounded-2xl bg-paper p-5">
      <p className="text-[17px]">{text}</p>
      <div className="mt-4 flex gap-2">
        <Link href="/dashboard" className="btn btn-primary">Go to dashboard</Link>
        {cta && <Link href="/advertise" className="btn btn-ghost">Choose a spot again</Link>}
      </div>
    </div>
  );
}
