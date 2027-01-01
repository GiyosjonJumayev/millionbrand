import { redirect } from "next/navigation";
import { OrderTable } from "@/components/OrderTable";
import { currentUser } from "@/lib/auth";
import { releaseExpired } from "@/lib/inventory";
import { ordersOf } from "@/lib/orders";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { href } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/payments">) {
  const { lang } = await langOf(props.params);
  return { title: getConsole(lang).paymentsTitle, robots: { index: false } };
}

export default async function Payments(props: PageProps<"/[lang]/dashboard/payments">) {
  const { lang, t } = await langOf(props.params);
  const c = getConsole(lang), user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard/payments")}`));
  releaseExpired();
  const orders = ordersOf(user.id, 500);
  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{c.paymentsTitle}</h1>
      <p className="mt-1 text-muted">{c.paymentsLead}</p>
      {orders.length ? <OrderTable lang={lang} t={t} orders={orders} /> : <p className="mt-6 rounded-2xl bg-paper p-6">{c.noPayments}</p>}
    </div>
  );
}
