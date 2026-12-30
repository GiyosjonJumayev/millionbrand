import fs from "node:fs";
import { db, DATA_DIR } from "./db";
import { reconcile } from "./reconcile";
import { enabledProviders, PROVIDER_NAMES } from "./payments";
import { getState, setState } from "./ops";
import { alertAdmins, databaseDown, databaseUp, report, resolve, STATE_KINDS } from "./problems";
import { parseTime } from "@/i18n/config";

/*
 * Looks at the running site every few minutes and reports what is wrong (lib/problems.ts). It runs inside the
 * server, so it can't say that the server itself is gone: it says so after the restart, and
 * .github/workflows/uptime.yml watches from outside in the meantime.
 */

const MINUTE = 60_000, HOUR = 60 * MINUTE;
/** Longer than a restart after an update takes. */
const OUTAGE = 5 * MINUTE;
/** GitHub can start the daily job an hour or more late. */
const DAILY_LATE = 30 * HOUR;
/** This many buyers opened a payment page in a day and none finished: probably not their choice. */
const STALLED = 5;

const age = (key: string) => { const s = getState(key); return s ? Date.now() - parseTime(s.updated_at) : null; };

/** Free space on the disk that holds the database and pictures. */
function disk() {
  const s = fs.statfsSync(DATA_DIR);
  const free = s.bavail * s.bsize, all = s.blocks * s.bsize;
  return { low: free < Math.min(500e6, all * 0.1), mb: Math.round(free / 1e6) };
}

/** Payment methods that buyers opened in the last day without a single payment coming through. */
function stalled() {
  return db().prepare(
    `SELECT y.provider, COUNT(DISTINCT o.user_id) n FROM payments y JOIN orders o ON o.id = y.order_id
     WHERE y.status = 'created' AND y.created_at BETWEEN datetime('now', '-1 day') AND datetime('now', '-30 minutes')
     AND NOT EXISTS (SELECT 1 FROM payments s WHERE s.provider = y.provider AND s.status IN ('succeeded','refunded') AND COALESCE(s.updated_at, s.created_at) > datetime('now', '-1 day'))
     GROUP BY y.provider HAVING n >= ?`
  ).all(STALLED) as { provider: string; n: number }[];
}

/** One look at everything. Returns false when the database doesn't work. */
export function runChecks(): boolean {
  try {
    setState("heartbeat", new Date().toISOString()); // proves that the database takes writes
    alertAdmins();
    databaseUp();
  } catch (e) {
    databaseDown(e);
    return false;
  }
  const d = db();
  if (!getState("first_check")) setState("first_check", new Date().toISOString());

  const check = (kind: "disk" | "mismatch" | "mail" | "daily" | "backup", bad: false | { vars?: Record<string, string | number>; detail?: string }) =>
    bad ? report(kind, bad) : resolve(kind);

  const space = disk();
  check("disk", space.low && { vars: { mb: space.mb } });

  const wrong = reconcile().filter((r) => r.issue === "paidNotMarked" || r.issue === "noPayment");
  check("mismatch", wrong.length > 0 && { vars: { n: wrong.length }, detail: wrong.slice(0, 5).map((r) => `#${r.order_id}`).join(", ") });

  const quiet = stalled();
  for (const p of enabledProviders()) {
    const s = quiet.find((x) => x.provider === p);
    if (s) report("stalled", { key: p, vars: { provider: PROVIDER_NAMES[p], n: s.n } });
    else resolve("stalled", p);
  }

  const mail = d.prepare("SELECT status, error FROM mail_outbox WHERE status IN ('sent','failed') AND created_at > datetime('now', '-7 days') ORDER BY id DESC LIMIT 3").all() as { status: string; error: string | null }[];
  if (mail.length === 3 && mail.every((m) => m.status === "failed")) report("mail", { detail: mail[0].error ?? "" });
  else if (mail[0]?.status !== "failed") resolve("mail");

  // Counted from the first check on a new server, so that it isn't late before its first night.
  const since = age("first_check") ?? 0;
  const late = !!process.env.CRON_SECRET && Math.min(age("last_cron") ?? Infinity, since) > DAILY_LATE;
  check("daily", late && {});
  check("backup", !!process.env.CRON_SECRET && !late && Math.min(age("last_backup") ?? Infinity, since) > DAILY_LATE && {});

  // A crash or a refused call that hasn't come back for a day is over; old entries go after three months.
  const events = STATE_KINDS.map(() => "?").join(",");
  d.prepare(`UPDATE problems SET fixed_at = ? WHERE fixed_at IS NULL AND kind NOT IN (${events}) AND last_at < ?`).run(new Date().toISOString(), ...STATE_KINDS, new Date(Date.now() - 24 * HOUR).toISOString());
  d.prepare("DELETE FROM problems WHERE fixed_at < ?").run(new Date(Date.now() - 90 * 24 * HOUR).toISOString());
  return true;
}

/** After a start: was the site away for longer than an update takes? */
export function noticeOutage(now = Date.now()) {
  const last = getState("heartbeat");
  const from = last ? Date.parse(last.value) : NaN;
  if (!(now - from > OUTAGE)) return;
  alertAdmins();
  report("down", { key: last!.value, vars: { from, to: now }, over: true });
}

/** Starts the timers, once per server. */
export function startWatch() {
  const g = globalThis as typeof globalThis & { __mbwatch?: boolean };
  if (g.__mbwatch) return;
  g.__mbwatch = true;
  const safely = (fn: () => void) => { try { fn(); } catch (e) { console.error(JSON.stringify({ level: "error", at: "watch", message: String(e) })); } };
  safely(noticeOutage);
  safely(runChecks);
  let n = 0;
  setInterval(() => safely(() => {
    // The mark that shows when the site went away is set every minute, the checks run every fifth.
    if (++n % 5 === 0) runChecks();
    else try { setState("heartbeat", new Date().toISOString()); } catch (e) { databaseDown(e); }
  }), MINUTE).unref();
}
