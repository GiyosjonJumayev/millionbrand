import { getConsole } from "@/i18n/console";
import { HelpList, type HelpTopic } from "@/components/HelpList";
import { SupportBox } from "@/components/SupportBox";
import {
  ADDRESS_YEAR_CENTS, CENTRE, FEATURED_WEEK_CENTS, money, PAGE_PLANS, priceStep, quoteCents, REFERRAL_CREDIT_CENTS, REFERRAL_MIN_CENTS, RESERVATION_MINUTES, SEARCH_AD_WEEK_CENTS, SPOTLIGHT_DAY_CENTS,
  assistantAllowance,
} from "@/lib/config";
import { bankSettings } from "@/lib/bank";
import { addressPlaces } from "@/lib/domains";
import { inventoryStats } from "@/lib/inventory";
import { MARKETS, providersFor } from "@/lib/markets";
import { setupRules } from "@/lib/setups";
import { telegramEnabled } from "@/lib/telegram";
import { aiOn } from "@/lib/translate";
import { getHelp, TOPICS, type QuestionId, type TopicId } from "@/i18n/help";
import type { Dict } from "@/i18n/dict";
import { alternates, langOf } from "@/i18n/server";
import { fill, href, INTL } from "@/i18n/config";

// Prices and payment methods come from this server's settings, which the build doesn't know.
export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/help">) {
  const { lang } = await langOf(props.params);
  const h = getHelp(lang);
  return { title: h.title, description: h.lead, alternates: alternates(lang, "/help") };
}

/** The name of the page an answer leads to, as its own menu calls it. */
const pageName = (t: Dict): Record<string, string> => ({
  "/business": t.nav.business, "/register": t.auth.createBtn, "/advertise": t.nav.getSpot, "/#pricing": t.nav.pricing, "/legal#rules": t.footer.rules, "/legal#refunds": t.footer.refunds,
  "/dashboard": t.dashboard.title, "/dashboard/inbox": t.leads.title, "/dashboard/digest": t.digest.link, "/dashboard/invite": t.growth.inviteTitle,
  "/dashboard/security": t.security.link, "/forgot": t.auth.forgotTitle, "/brands": t.nav.directory,
});

export default async function Help(props: PageProps<"/[lang]/help">) {
  const { lang, t } = await langOf(props.params);
  const h = getHelp(lang);
  const m = (cents: number) => money(cents, INTL[lang]);
  const unit = priceStep(inventoryStats().sold).unitCents;
  const setup = setupRules(), bank = bankSettings();
  const ways = providersFor(MARKETS.UZ);
  const local = ways.includes("payme") || ways.includes("click"), card = ways.includes("stripe");
  const vars = {
    unit: m(unit), example: m(quoteCents({ x: 0, y: 0, w: 10, h: 10 }, unit)), centre: CENTRE.multiplier, hold: RESERVATION_MINUTES,
    methods: local && card ? h.payBoth : card ? h.payCard : h.payUz,
    setup: fill(setup.free ? h.setupFree : h.setupPaid, { price: m(setup.cents), days: setup.days }),
    plus: m(PAGE_PLANS.plus.month), pro: m(PAGE_PLANS.pro.month), answers: assistantAllowance(), featured: m(FEATURED_WEEK_CENTS), spotlight: m(SPOTLIGHT_DAY_CENTS), search: m(SEARCH_AD_WEEK_CENTS),
    address: m(ADDRESS_YEAR_CENTS), min: m(REFERRAL_MIN_CENTS), credit: m(REFERRAL_CREDIT_CENTS),
    claim: t.listings.claimBtn, removeBtn: t.listings.removeBtn, report: t.brand.report, forgot: t.auth.forgot,
    bankMin: m(bank.min * 100), bankDays: bank.days, bankMethod: t.bank.optTitle,
  };
  const names: Record<string, string> = { ...pageName(t), "/dashboard/inbox": getConsole(lang).customers };
  const hidden: QuestionId[] = [...(telegramEnabled() ? [] : ["telegram", "tg", "follow"] as const), ...(bank.on ? [] : ["company"] as const), ...(aiOn() ? [] : ["import", "assistant"] as const), ...(addressPlaces() > 0 ? [] : ["address"] as const)];
  const topics: HelpTopic[] = (Object.keys(TOPICS) as TopicId[]).map((id) => ({
    id: `topic-${id}`,
    title: h.topics[id],
    items: (Object.entries(TOPICS[id]) as [QuestionId, string][]).filter(([q]) => !hidden.includes(q)).map(([q, path]) => ({
      id: q, q: h.q[q][0], a: fill(h.q[q][1], vars), link: path ? [names[path], href(lang, path)] : null,
    })),
  }));
  const forSearch = {
    "@context": "https://schema.org", "@type": "FAQPage", inLanguage: lang,
    mainEntity: topics.flatMap((x) => x.items).map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(forSearch).replace(/</g, "\\u003c") }} />
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{h.title}</h1>
      <p className="mt-2 text-[17px] text-muted">{h.lead}</p>
      <HelpList topics={topics} labels={{ search: h.search, noneTitle: h.noneTitle, none: h.none, found: h.found, copy: h.copy, copied: h.copied }} />
      <SupportBox lang={lang} />
    </div>
  );
}
