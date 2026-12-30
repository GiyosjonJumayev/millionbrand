import { AdminNav } from "@/components/AdminNav";
import { AlertTest, MarkFixed } from "@/components/AlertActions";
import { TelegramConnect } from "@/components/TelegramConnect";
import { db } from "@/lib/db";
import { getState } from "@/lib/ops";
import { openProblems, pastProblems, problemText, STATE_KINDS } from "@/lib/problems";
import { telegramEnabled } from "@/lib/telegram";
import { adminPage } from "../guard";
import { getAlerts } from "@/i18n/alerts";
import { langOf } from "@/i18n/server";
import { ago, fill } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/alerts">) {
  const { lang } = await langOf(props.params);
  return { title: getAlerts(lang).title, robots: { index: false } };
}

const SECRETS = ["SITE_URL", "CRON_SECRET", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"] as const;

export default async function Alerts(props: PageProps<"/[lang]/admin/alerts">) {
  const { lang, t, user } = await adminPage(props.params);
  const a = getAlerts(lang);
  const open = openProblems(), past = pastProblems();
  const chat = (db().prepare("SELECT telegram_chat_id chat FROM users WHERE id = ?").get(user.id) as { chat: string | null }).chat;
  const bot = telegramEnabled();
  const last = (key: string) => { const s = getState(key); return s ? fill(a.lastRun, { ago: ago(s.value, lang) }) : a.never; };

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="alerts" />
      <div className="mx-auto mt-6 max-w-3xl">
        <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{a.title}</h1>
        <p className="mt-2 text-muted">{a.lead}</p>
        <p role="status" data-testid="alerts-summary" className={`mt-5 rounded-2xl p-5 text-lg font-semibold ${open.length ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>
          {open.length ? fill(a.openN, { n: open.length }) : a.allGood}
        </p>

        {open.length > 0 && (
          <ul className="mt-4 divide-y divide-line rounded-2xl border border-line" data-testid="open-problems">
            {open.map((p) => {
              const x = problemText(p, lang);
              return (
                <li key={p.id} className="p-5" data-kind={p.kind}>
                  <h2 className="break-words font-semibold">{x.title}</h2>
                  <p className="mt-1 text-[15px]">{x.action}</p>
                  {p.detail && <p className="mt-2 break-words text-sm text-muted">{a.detail}: <span className="font-mono text-xs">{p.detail}</span></p>}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-muted">{p.count > 1 ? fill(a.seen, { n: p.count, ago: ago(p.last_at, lang) }) : fill(a.since, { ago: ago(p.first_at, lang) })}</p>
                    {/* A check that still sees the problem would only open it again. */}
                    {!STATE_KINDS.includes(p.kind) && <MarkFixed id={p.id} label={a.markFixed} />}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <section className="mt-10">
          <h2 className="font-display text-xl font-bold">{a.where}</h2>
          <p className="mt-1 text-[15px] text-muted">{bot && chat ? a.toTelegram : fill(bot ? a.toEmail : a.noBot, { email: user.email })}</p>
          {bot && <div className="mt-4"><TelegramConnect enabled connected={!!chat} /></div>}
          <AlertTest label={a.test} telegram={a.testTelegram} email={fill(a.testEmail, { email: user.email })} failed={a.testFailed} />
        </section>

        <section className="mt-10">
          <h2 className="font-display text-xl font-bold">{a.watchers}</h2>
          <dl className="mt-3 divide-y divide-line rounded-2xl border border-line">
            <div className="p-5" data-testid="inside-check">
              <dt className="font-semibold">{a.inside}</dt>
              <dd className="mt-1 text-[15px] text-muted">{a.insideText} {last("heartbeat")}</dd>
            </div>
            <div className="p-5" data-testid="outside-check">
              <dt className="font-semibold">{a.outside}</dt>
              <dd className="mt-1 text-[15px] text-muted">
                {a.outsideText} {last("outside_check")}
                {!getState("outside_check") && (
                  <>
                    <p className="mt-3">{a.outsideHow}</p>
                    <ul className="mt-2 space-y-1">
                      {SECRETS.map((s) => (
                        <li key={s}><code className="rounded bg-paper px-1.5 py-0.5 text-sm text-ink">{s}</code>{s === "TELEGRAM_CHAT_ID" && <> {chat ? fill(a.outsideChat, { chat }) : a.outsideNoChat}</>}</li>
                      ))}
                    </ul>
                  </>
                )}
              </dd>
            </div>
          </dl>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-xl font-bold">{a.past}</h2>
          {past.length === 0 ? <p className="mt-2 text-[15px] text-muted">{a.pastEmpty}</p> : (
            <ul className="mt-3 divide-y divide-line text-[15px]" data-testid="past-problems">
              {past.map((p) => (
                <li key={p.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5">
                  <span className="min-w-0 break-words">{problemText(p, lang).title}</span>
                  <span className="text-sm text-muted">{ago(p.fixed_at!, lang)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
