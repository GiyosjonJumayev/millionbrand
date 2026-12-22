import QRCode from "qrcode";
import { db, audit } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { newSecret, otpauthUrl, verifyCode } from "@/lib/totp";
import { limit } from "@/lib/ratelimit";

/**
 * Turn two-step sign-in on or off.
 * start: makes a new secret (not active yet) and returns it with a QR code.
 * enable: activates it once a code from the app matches. disable: needs a current code.
 */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  limit(req, "2fa-manage", 20, 15 * 60, String(user.id));
  const { action, code } = await req.json();
  const d = db();
  const row = d.prepare("SELECT totp_secret, totp_enabled, totp_last_step FROM users WHERE id = ?").get(user.id) as
    { totp_secret: string | null; totp_enabled: number; totp_last_step: number };

  if (action === "start") {
    if (row.totp_enabled) throw new HttpError(409, "Two-step sign-in is already on.");
    const secret = newSecret();
    d.prepare("UPDATE users SET totp_secret = ?, totp_last_step = 0 WHERE id = ?").run(secret, user.id);
    const url = otpauthUrl(secret, user.email);
    const qr = await QRCode.toString(url, { type: "svg", margin: 1, width: 200 });
    return Response.json({ secret, url, qr });
  }
  if (action !== "enable" && action !== "disable") throw new HttpError(400, "Unknown action.");
  if (!row.totp_secret) throw new HttpError(400, "Start the setup first.");
  if (action === "enable" && row.totp_enabled) throw new HttpError(409, "Two-step sign-in is already on.");
  if (action === "disable" && !row.totp_enabled) throw new HttpError(409, "Two-step sign-in is already off.");
  const step = verifyCode(row.totp_secret, String(code ?? ""), row.totp_last_step);
  if (step === null) throw new HttpError(400, "That code is not right. Check the time on your phone and try again.");
  if (action === "enable") d.prepare("UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE id = ?").run(step, user.id);
  else d.prepare("UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_last_step = 0 WHERE id = ?").run(user.id);
  audit(user.id, action === "enable" ? "2fa_on" : "2fa_off", "user", user.id);
  return Response.json({ ok: true });
});
