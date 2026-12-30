// Watches the site from outside. .github/workflows/uptime.yml runs this every ten minutes or so: it opens the health
// address and the home page, and writes to Telegram when the site stops answering and when it is back.
// The last result is kept in uptime-state.txt between runs, so an outage means two messages, not one every run.
// Needs SITE_URL. Optional: CRON_SECRET (also runs the site's own checks), TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID
// (several chats separated by commas), ALERT_LANG (uz, ru or en).
import fs from "node:fs";

const env = process.env;
const site = (env.SITE_URL ?? "").trim().replace(/\/$/, "");
const STATE = env.UPTIME_STATE ?? "uptime-state.txt";
const WAIT = Number(env.UPTIME_WAIT_MS ?? 20_000);
if (!site) { console.log("SITE_URL is not set; skipping"); process.exit(0); }

const TEXT = {
  uz: { down: "🔴 Sayt javob bermayapti: {site}\n\nSabab: {why}\n\nRailway’da saytni va loglarni tekshiring. Sayt qaytsa, yana yozaman.", up: "✅ Sayt yana ishlayapti: {site}" },
  ru: { down: "🔴 Сайт не отвечает: {site}\n\nПричина: {why}\n\nПроверьте сайт и логи в Railway. Когда сайт вернётся, я напишу ещё раз.", up: "✅ Сайт снова работает: {site}" },
  en: { down: "🔴 The site isn't answering: {site}\n\nReason: {why}\n\nCheck the site and its logs in Railway. I'll write again when it is back.", up: "✅ The site works again: {site}" },
};
const text = TEXT[env.ALERT_LANG] ?? TEXT.uz;

/** What is wrong with one address, or null. */
async function look(path, init) {
  try {
    const res = await fetch(site + path, { ...init, signal: AbortSignal.timeout(20_000) });
    await res.arrayBuffer();
    return res.ok ? null : `${path}: HTTP ${res.status}`;
  } catch (e) {
    return `${path}: ${e.cause?.code ?? e.name}`;
  }
}

async function send(message) {
  const chats = (env.TELEGRAM_CHAT_ID ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!env.TELEGRAM_BOT_TOKEN || !chats.length) return console.log("Telegram is not set; no message sent");
  const api = (env.TELEGRAM_API ?? "https://api.telegram.org").replace(/\/$/, "");
  for (const chat_id of chats) {
    const res = await fetch(`${api}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id, text: message, disable_web_page_preview: true }), signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    console.log(res?.ok ? "Telegram message sent" : `Telegram refused the message (${res?.status ?? "no connection"})`);
  }
}

// Three tries before calling it an outage: a restart after an update takes a few seconds.
let why = null;
for (let i = 0; i < 3; i++) {
  if (i) await new Promise((r) => setTimeout(r, WAIT));
  why = (await look("/api/health")) ?? (await look("/uz"));
  if (!why) break;
  console.log(why);
}

const before = fs.existsSync(STATE) ? fs.readFileSync(STATE, "utf8").trim() : "up";
const now = why ? "down" : "up";
const changed = now !== before;
if (changed) {
  await send(text[now].replace("{site}", site).replace("{why}", why ?? ""));
  fs.writeFileSync(STATE, now);
}
if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `changed=${changed}\n`);

if (!why && env.CRON_SECRET) {
  const bad = await look("/api/cron/watch?from=outside", { method: "POST", headers: { Authorization: `Bearer ${env.CRON_SECRET}` } });
  if (bad) console.log(bad);
}
console.log(`${site} is ${now}`);
// The run that first sees the outage fails, so GitHub sends its own email as well.
process.exit(why && changed ? 1 : 0);
