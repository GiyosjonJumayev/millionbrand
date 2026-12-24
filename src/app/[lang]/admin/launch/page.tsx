import { AdminNav } from "@/components/AdminNav";
import { MailTest } from "@/components/MailTest";
import { BackupButton } from "@/components/BackupButton";
import { launchChecks, listBackups } from "@/lib/ops";
import { adminPage } from "../guard";
import { langOf } from "@/i18n/server";
import { fill, num } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/launch">) {
  const { t } = await langOf(props.params);
  return { title: t.ops.title, robots: { index: false } };
}

const DOT = { ok: "bg-emerald-500", warn: "bg-amber-400", fail: "bg-red-500" } as const;

export default async function Launch(props: PageProps<"/[lang]/admin/launch">) {
  const { lang, t } = await adminPage(props.params);
  const o = t.ops;
  const checks = launchChecks();
  const blockers = checks.filter((c) => c.status === "fail").length;
  const texts = o.checks as Record<string, string[]>;
  const status = o.status as Record<string, string>;
  const backups = listBackups().slice(0, 10);
  const order = { fail: 0, warn: 1, ok: 2 } as const;

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="launch" />
      <div className="mx-auto mt-6 max-w-3xl">
        <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{o.title}</h1>
        <p className="mt-2 text-muted">{o.lead}</p>
        <p role="status" data-testid="launch-summary" className={`mt-5 rounded-2xl p-5 text-lg font-semibold ${blockers ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>
          {blockers ? fill(o.notReady, { n: blockers }) : o.ready}
        </p>
        <ul className="mt-6 divide-y divide-line rounded-2xl border border-line" data-testid="launch-checks">
          {[...checks].sort((a, b) => order[a.status] - order[b.status]).map((c) => (
            <li key={c.id} className="flex gap-4 p-4" data-check={c.id} data-status={c.status}>
              <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${DOT[c.status]}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{texts[c.id]?.[0] ?? c.id} <span className="ml-1 text-sm font-normal text-muted">· {status[c.status]}</span></p>
                {c.status !== "ok" && <p className="mt-1 text-[15px] text-muted">{texts[c.id]?.[1]}</p>}
                {c.detail && <p className="mt-1 break-all font-mono text-xs text-muted">{c.detail}</p>}
                {c.id === "mail" && <MailTest />}
              </div>
            </li>
          ))}
        </ul>

        <section className="card mt-8 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold">{o.backupsTitle}</h2>
              <p className="mt-1 text-[15px] text-muted">{o.backupsLead}</p>
            </div>
            <BackupButton />
          </div>
          {backups.length === 0 ? <p className="mt-4 text-sm text-muted">{o.noBackups}</p> : (
            <ul className="mt-4 divide-y divide-line text-[15px]" data-testid="backups">
              {backups.map((b) => (
                <li key={b.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-mono text-sm">{b.name}</span>
                  <span className="text-sm text-muted">{fill(o.size, { mb: num(Math.round(b.bytes / 1e5) / 10, lang) })}</span>
                  <a href={`/api/admin/backups?name=${encodeURIComponent(b.name)}`} className="text-sm font-semibold text-brand-600 hover:underline" download>{o.download}</a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
