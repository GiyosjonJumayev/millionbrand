import fs from "node:fs";
import path from "node:path";
import { db, DATA_DIR } from "./db";
import { demoMode } from "./mode";
import { enabledProviders } from "./payments";
import { verifyPassword } from "./auth";
import { hasSupport } from "./support";
import { bankSettings } from "./bank";

/*
 * Running the site for real: database backups, a record of scheduled jobs, and the
 * launch checklist admins see before taking real money.
 */

export const BACKUP_DIR = process.env.BACKUP_DIR ?? path.join(DATA_DIR, "backups");
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP) || 14);
const NAME = /^millionbrands-\d{8}-\d{9}\.db$/;

export const setState = (key: string, value: string) =>
  db().prepare("INSERT INTO ops_state (key, value, updated_at) VALUES (?,?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run(key, value);
export const getState = (key: string) =>
  db().prepare("SELECT value, updated_at FROM ops_state WHERE key = ?").get(key) as { value: string; updated_at: string } | undefined;

export type Backup = { name: string; bytes: number; at: string };

export function listBackups(): Backup[] {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs.readdirSync(BACKUP_DIR).filter((n) => NAME.test(n)).sort().reverse().map((name) => {
    const st = fs.statSync(path.join(BACKUP_DIR, name));
    return { name, bytes: st.size, at: st.mtime.toISOString() };
  });
}

/**
 * A consistent copy of the live database (SQLite's online backup, safe while the site runs),
 * keeping the newest BACKUP_KEEP copies. Logos live in DATA_DIR/uploads: snapshot the whole
 * volume at your host as well.
 */
export async function backupNow(): Promise<Backup> {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  // 20261219-061502123: date, then time to the millisecond, so two backups never share a name.
  const stamp = new Date().toISOString().replace(/[-:.]/g, "").replace("T", "-").slice(0, 18);
  const name = `millionbrands-${stamp}.db`;
  const file = path.join(BACKUP_DIR, name);
  await db().backup(file);
  for (const old of listBackups().slice(KEEP)) fs.rmSync(path.join(BACKUP_DIR, old.name), { force: true });
  setState("last_backup", name);
  return { name, bytes: fs.statSync(file).size, at: new Date().toISOString() };
}

/** Only a file this code wrote, by exact name: never a path from the request. */
export function backupPath(name: string): string | null {
  if (!NAME.test(name)) return null;
  const file = path.join(BACKUP_DIR, name);
  return fs.existsSync(file) ? file : null;
}

export type CheckStatus = "ok" | "warn" | "fail";
export type Check = { id: string; status: CheckStatus; detail?: string };

const hoursSince = (sqlTime?: string) => (sqlTime ? (Date.now() - Date.parse(sqlTime.replace(" ", "T") + "Z")) / 36e5 : Infinity);

/**
 * Email is the only way back into a lost account, so it must really work: fails when nothing is set, when
 * SMTP is used on a Railway plan that may block it and nothing was sent yet, or when the last email bounced off.
 */
function mailCheck(): Check {
  const env = process.env;
  if (!env.RESEND_API_KEY && !env.SMTP_URL) return { id: "mail", status: "fail" };
  const last = db().prepare("SELECT status, error FROM mail_outbox WHERE status IN ('sent','failed') ORDER BY id DESC LIMIT 1").get() as { status: string; error: string | null } | undefined;
  if (last?.status === "failed") return { id: "mail", status: "fail", detail: last.error ?? undefined };
  if (!last && !env.RESEND_API_KEY && env.RAILWAY_ENVIRONMENT_ID) return { id: "mail", status: "warn", detail: "SMTP + Railway" };
  return { id: "mail", status: env.MAIL_FROM && last ? "ok" : "warn", detail: env.RESEND_API_KEY ? "Resend" : "SMTP" };
}

/** What still stands between this server and taking real money. Ids map to texts in the dictionary. */
export function launchChecks(): Check[] {
  const env = process.env;
  const d = db();
  const providers = enabledProviders();
  const real = providers.filter((p) => p !== "demo");
  const site = env.SITE_URL ?? "";
  const admins = d.prepare("SELECT id, password_hash, totp_enabled FROM users WHERE role = 'admin' AND status = 'active'").all() as { id: number; password_hash: string; totp_enabled: number }[];
  const samples = (d.prepare("SELECT COUNT(*) n FROM brands WHERE is_sample = 1 AND status = 'live'").get() as { n: number }).n;
  const bank = bankSettings();
  const cron = getState("last_cron");
  const backup = getState("last_backup");
  const keys: Record<string, string[]> = {
    payme: ["PAYME_MERCHANT_ID", "PAYME_KEY"], click: ["CLICK_SERVICE_ID", "CLICK_MERCHANT_ID", "CLICK_SECRET_KEY"], stripe: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
  };
  const missingKeys = real.flatMap((p) => (keys[p] ?? []).filter((k) => !env[k]));
  const c = (id: string, status: CheckStatus, detail?: string): Check => ({ id, status, detail });
  return [
    c("site", /^https:\/\//.test(site) ? "ok" : site ? "warn" : "fail", site || undefined),
    c("payments", real.length && !missingKeys.length ? "ok" : "fail", real.length ? (missingKeys.length ? missingKeys.join(", ") : real.join(", ")) : undefined),
    c("demoPay", providers.includes("demo") ? "fail" : "ok"),
    c("rate", env.UZS_PER_USD ? "ok" : "warn", env.UZS_PER_USD),
    mailCheck(),
    c("company", bank.name && bank.address && bank.inn ? "ok" : "warn"),
    c("bank", bank.on ? "ok" : "warn"),
    c("adminPassword", admins.some((a) => verifyPassword("admin1234", a.password_hash)) ? "fail" : "ok"),
    c("admin2fa", admins.length && admins.every((a) => a.totp_enabled) ? "ok" : "fail", `${admins.filter((a) => a.totp_enabled).length}/${admins.length}`),
    c("demoMode", !demoMode() ? "ok" : "warn"),
    c("samples", samples ? "fail" : "ok", samples ? String(samples) : undefined),
    c("cron", !env.CRON_SECRET ? "fail" : hoursSince(cron?.updated_at) < 26 ? "ok" : "warn", cron?.updated_at),
    c("backup", hoursSince(backup?.updated_at) < 26 ? "ok" : "warn", backup?.updated_at),
    c("telegram", env.TELEGRAM_BOT_TOKEN ? "ok" : "warn"),
    c("alerts", env.TELEGRAM_BOT_TOKEN && d.prepare("SELECT 1 FROM users WHERE role = 'admin' AND status = 'active' AND telegram_chat_id IS NOT NULL").get() ? "ok" : "warn"),
    c("support", hasSupport() ? "ok" : "warn"),
    c("ai", env.ANTHROPIC_API_KEY && env.AI_DISABLED !== "1" ? "ok" : "warn"),
  ];
}
