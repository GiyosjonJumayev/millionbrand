import { notFound } from "next/navigation";
import { AssistantSettings } from "@/components/AssistantSettings";
import { ideasFor } from "@/components/page/ideas";
import { BrandTabs } from "@/components/BrandTabs";
import { answersUsed, assistantOf, chatsOf, missedOf } from "@/lib/assistant";
import { publicBooking } from "@/lib/booking";
import { catalogOf } from "@/lib/catalog";
import { assistantAllowance } from "@/lib/config";
import { planOf } from "@/lib/pages";
import { aiOn } from "@/lib/translate";
import { langOf } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/assistant">) {
  const { t } = await langOf(props.params);
  return { title: t.assistant.title, robots: { index: false } };
}

export default async function AssistantPage(props: PageProps<"/[lang]/dashboard/brand/[id]/assistant">) {
  const { lang, t, brand: b } = await brandPage(props.params, "/assistant");
  if (!aiOn()) notFound();
  const g = t.assistant;
  const s = assistantOf(b), pro = planOf(b) === "pro", used = answersUsed(b.id), all = assistantAllowance();
  const chats = chatsOf(b.id);
  const has = { hours: !!b.hours, prices: catalogOf(b.id).length > 0, address: !!b.address, booking: !!publicBooking(b, lang)?.services.length };
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="assistant" />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{g.title}</h1>
        <p className="mt-2 max-w-2xl text-muted">{g.lead}</p>
        {pro && <p className={`mt-3 ${used >= all ? "rounded-xl bg-amber-50 p-4 text-amber-950" : "font-semibold"}`} data-testid="assistant-used">{fill(used >= all ? g.usedUp : g.used, { n: used, all })}</p>}
        <AssistantSettings key={b.id} brandId={b.id} name={b.name} on={s.on} notes={s.notes} pro={pro} live={b.status === "live"} missed={missedOf(b.id)} ideas={ideasFor(has, g)} />
        {(pro || chats.length > 0) && (
          <section className="mt-12" data-testid="assistant-chats">
            <h2 className="font-display text-2xl font-bold">{g.chats}</h2>
            <p className="mt-1 text-muted">{chats.length ? g.chatsHint : g.noChats}</p>
            <div className={chats.length ? "mt-4 divide-y divide-line border-y border-line" : ""}>
              {chats.map((c) => (
                <details key={c.id} className="group py-3">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-4 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{c.messages[0]?.body}</span>
                    <span className="shrink-0 text-sm text-muted">{c.created_at.slice(0, 10).split("-").reverse().join(".")}</span>
                    <span aria-hidden="true" className="text-2xl leading-none text-brand-600 group-open:rotate-45">+</span>
                  </summary>
                  <dl className="mt-2 space-y-2 pb-2">
                    {c.messages.map((m, i) => <div key={i} className="sm:flex sm:gap-4"><dt className="shrink-0 text-sm text-muted sm:w-28 sm:pt-0.5">{m.role === "user" ? g.visitor : g.tab}</dt><dd className="min-w-0 whitespace-pre-line">{m.body}</dd></div>)}
                  </dl>
                </details>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
