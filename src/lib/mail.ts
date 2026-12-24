import nodemailer, { type Transporter } from "nodemailer";
import { db } from "./db";

/**
 * Sends email through SMTP when SMTP_URL is set (any provider: Mailgun, SendGrid, Yandex,
 * Google Workspace). Without it, mail is written to the server log and kept in mail_outbox
 * so it can be read in development and tests. Every message is recorded, without its body
 * once it was sent.
 */
type G = typeof globalThis & { __mbmail?: Transporter };

function transport(): Transporter | null {
  if (!process.env.SMTP_URL) return null;
  const g = globalThis as G;
  g.__mbmail ??= nodemailer.createTransport(process.env.SMTP_URL);
  return g.__mbmail;
}

export async function sendMail(to: string, subject: string, text: string) {
  // Accounts made through Telegram have a placeholder address until the owner adds a real one.
  if (to.endsWith(".invalid")) return;
  const d = db();
  const id = Number(d.prepare("INSERT INTO mail_outbox (to_email, subject, body, status) VALUES (?,?,?, 'queued')").run(to, subject, text).lastInsertRowid);
  const t = transport();
  if (!t) {
    d.prepare("UPDATE mail_outbox SET status = 'logged' WHERE id = ?").run(id);
    console.info(`[mail] to ${to}: ${subject}\n${text}`);
    return;
  }
  try {
    await t.sendMail({ from: process.env.MAIL_FROM ?? "Million Brands <no-reply@millionbrands.uz>", to, subject, text });
    d.prepare("UPDATE mail_outbox SET status = 'sent', body = '' WHERE id = ?").run(id);
  } catch (e) {
    console.error("[mail] failed", e);
    d.prepare("UPDATE mail_outbox SET status = 'failed', body = '', error = ? WHERE id = ?").run(String((e as Error).message).slice(0, 500), id);
  }
}

/** Whether mail really reaches people: SMTP is set, or this is a demo or test server where the log stands in. */
export const mailReady = () => !!process.env.SMTP_URL || process.env.DEMO_MODE !== "false";

/** Absolute site address for links in messages. */
export const siteUrl = (req?: Request) => process.env.SITE_URL ?? (req ? new URL(req.url).origin : "http://localhost:3000");
