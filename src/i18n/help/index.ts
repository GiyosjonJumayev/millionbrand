import type { Locale } from "../config";
import en from "./en";
import ru from "./ru";
import uz from "./uz";

/*
 * The help page's questions. The text is outside dict/, which every visitor's browser loads.
 * To add one: put its id under a topic here (with the page it leads to) and its question and answer in en, ru and uz.
 * TypeScript complains until all three have it.
 */
export const TOPICS = {
  start: { begin: "/register", what: "/business", size: "/advertise", price: "/#pricing", logo: "/advertise", forever: "", rules: "/legal#rules" },
  pay: { how: "", company: "", hold: "/dashboard", waiting: "/dashboard", receipt: "/dashboard", refund: "/legal#refunds" },
  review: { time: "", declined: "", changes: "", badge: "" },
  page: { build: "/dashboard", import: "", setup: "", languages: "", catalog: "", booking: "", assistant: "", plans: "", address: "", starter: "/brands" },
  customers: { leads: "/dashboard/inbox", telegram: "/dashboard/inbox", stats: "/dashboard/digest", coupons: "", follow: "", reviews: "" },
  grow: { boost: "", qr: "", invite: "/dashboard/invite" },
  account: { password: "/forgot", tg: "", team: "", safe: "/dashboard/security", remove: "/dashboard/security" },
} as const;

type Topics = typeof TOPICS;
export type TopicId = keyof Topics;
export type QuestionId = { [K in TopicId]: Extract<keyof Topics[K], string> }[TopicId];

export type HelpWords = {
  title: string; lead: string; search: string; noneTitle: string; none: string; found: string; copy: string; copied: string;
  topics: Record<TopicId, string>;
  /** Question, answer. Paragraphs are split by a blank line. */
  q: Record<QuestionId, [string, string]>;
  /** Used instead of the answer above, when it fits this server's settings. */
  payUz: string; payCard: string; payBoth: string; setupPaid: string; setupFree: string;
  contactTitle: string; contactLead: string; phone: string; allQuestions: string; needHelp: string;
};

const WORDS: Record<Locale, HelpWords> = { uz, ru, en, kk: ru, tr: en };
export const getHelp = (lang: Locale) => WORDS[lang];
