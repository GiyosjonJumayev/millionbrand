import { demoMode } from "./mode";
import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { db } from "./db";

/**
 * Sends email through Resend's web API when RESEND_API_KEY is set, else through SMTP when SMTP_URL is
 * set (any provider: Mailgun, SendGrid, Yandex, Google Workspace). Some hosts block SMTP: Railway does
 * on every plan below Pro, and there only the web API works. Without either, mail is written to the
 * server log and kept in mail_outbox so it can be read in development and tests. Every message is
 * recorded, without its body once it was sent.
 */
type G = typeof globalThis & { __mbmail?: Transporter };

function transport(): Transporter | null {
  if (!process.env.SMTP_URL) return null;
  const g = globalThis as G;
  // Short time limits: a blocked port must not keep a visitor waiting for two minutes.
  g.__mbmail ??= nodemailer.createTransport({ url: process.env.SMTP_URL, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 } as SMTPTransport.Options);
  return g.__mbmail;
}

async function viaResend(to: string, subject: string, text: string) {
  const res = await fetch(`${(process.env.RESEND_API ?? "https://api.resend.com").replace(/\/$/, "")}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: from(), to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

const from = () => process.env.MAIL_FROM ?? "Million Brands <no-reply@millionbrands.uz>";

/** Sends one plain-text email. Never throws; returns false when it could not be sent. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  // Accounts made through Telegram have a placeholder address until the owner adds a real one.
  if (to.endsWith(".invalid")) return false;
  const d = db();
  const id = Number(d.prepare("INSERT INTO mail_outbox (to_email, subject, body, status) VALUES (?,?,?, 'queued')").run(to, subject, text).lastInsertRowid);
  const t = process.env.RESEND_API_KEY ? null : transport();
  if (!t && !process.env.RESEND_API_KEY) {
    d.prepare("UPDATE mail_outbox SET status = 'logged' WHERE id = ?").run(id);
    console.info(`[mail] to ${to}: ${subject}\n${text}`);
    return true;
  }
  try {
    if (t) await t.sendMail({ from: from(), to, subject, text });
    else await viaResend(to, subject, text);
    d.prepare("UPDATE mail_outbox SET status = 'sent', body = '' WHERE id = ?").run(id);
    return true;
  } catch (e) {
    console.error("[mail] failed", e);
    d.prepare("UPDATE mail_outbox SET status = 'failed', body = '', error = ? WHERE id = ?").run(String((e as Error).message).slice(0, 500), id);
    return false;
  }
}

/** Whether mail can really be sent: Resend or SMTP is set, or this is a demo or test server where the log stands in. */
export const mailReady = () => !!process.env.RESEND_API_KEY || !!process.env.SMTP_URL || demoMode();

/** Absolute site address for links in messages. */
export const siteUrl = (req?: Request) => process.env.SITE_URL ?? (req ? new URL(req.url).origin : "http://localhost:3000");
