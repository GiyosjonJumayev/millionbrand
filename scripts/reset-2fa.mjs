// Turns off two-step sign-in for one account, e.g. when an admin lost their phone.
// Run on the server: node scripts/reset-2fa.mjs admin@example.com
import Database from "better-sqlite3";
import path from "node:path";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!email) { console.error("Usage: node scripts/reset-2fa.mjs <email>"); process.exit(1); }
const dir = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const db = new Database(path.join(dir, "millionbrands.db"));
const u = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
if (!u) { console.error("No account with that email."); process.exit(1); }
db.prepare("UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_last_step = 0 WHERE id = ?").run(u.id);
db.prepare("DELETE FROM sessions WHERE user_id = ?").run(u.id);
db.prepare("INSERT INTO audit_log (actor_id, action, entity, entity_id, data) VALUES (NULL, '2fa_reset_from_server', 'user', ?, '{}')").run(u.id);
console.log(`Two-step sign-in turned off for ${email}. They are signed out and can set it up again.`);
