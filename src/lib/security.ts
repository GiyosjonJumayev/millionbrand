import { db } from "./db";
import { sendMail, siteUrl } from "./mail";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

/** A short, readable name for a browser's user-agent string: "Chrome on Android". */
export function deviceName(ua: string): string {
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /YaBrowser/.test(ua) ? "Yandex Browser" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : ua ? "Browser" : "Unknown";
  const o = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return o ? `${b} · ${o}` : b;
}

/** Emails the account owner when someone signs in from an address not seen before. */
export async function warnNewSignIn(userId: number, req: Request) {
  const u = db().prepare("SELECT email, lang FROM users WHERE id = ?").get(userId) as { email: string; lang: string } | undefined;
  if (!u) return;
  const lang = isLocale(u.lang) ? u.lang : "uz";
  const s = db().prepare("SELECT ip, ua FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(userId) as { ip: string; ua: string } | undefined;
  const m = getDict(lang).mail;
  await sendMail(u.email, m.newSignInSubject, fill(m.newSignInBody, {
    when: new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC",
    device: deviceName(s?.ua ?? ""),
    ip: s?.ip ?? "",
    url: `${siteUrl(req)}/${lang}/dashboard/security`,
  }));
}

/** Emails the account owner after their password changes, with a link to reset it if it wasn't them. */
export async function warnPasswordChanged(userId: number, req: Request) {
  const u = db().prepare("SELECT email, lang FROM users WHERE id = ?").get(userId) as { email: string; lang: string } | undefined;
  if (!u) return;
  const lang = isLocale(u.lang) ? u.lang : "uz";
  const m = getDict(lang).mail;
  await sendMail(u.email, m.passwordChangedSubject, fill(m.passwordChangedBody, { url: `${siteUrl(req)}/${lang}/forgot` }));
}
