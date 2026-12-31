// One-time bot setup: points the bot's webhook at this site, adds the commands (/start, /following, /stop) and puts an
// "Open" button (the Mini App) next to the message box. Run after deploying, on any machine:
//   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... SITE_URL=https://your.site node scripts/telegram-setup.mjs
const token = process.env.TELEGRAM_BOT_TOKEN, secret = process.env.TELEGRAM_WEBHOOK_SECRET, site = process.env.SITE_URL;
if (!token || !secret || !site?.startsWith("https://")) {
  console.error("Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and SITE_URL (https) first.");
  process.exit(1);
}
const lang = process.env.TELEGRAM_APP_LANG ?? "uz";
const call = async (method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  console.log(method, j.ok ? "ok" : j.description);
  if (!j.ok) process.exitCode = 1;
};
await call("setWebhook", { url: `${site}/api/telegram/webhook`, secret_token: secret, allowed_updates: ["message", "callback_query"] });
const commands = (following, stop) => [{ command: "start", description: "Million Brands" }, { command: "following", description: following }, { command: "stop", description: stop }];
await call("setMyCommands", { commands: commands("Kuzatayotgan brendlarim", "Aksiyalar kelishini to‘xtatish") });
await call("setMyCommands", { language_code: "ru", commands: commands("Мои подписки на бренды", "Больше не присылать акции") });
await call("setMyCommands", { language_code: "en", commands: commands("Brands I follow", "Stop all offers") });
await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Million Brands", web_app: { url: `${site}/${lang}/tg` } } });
