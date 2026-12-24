import { handle, HttpError, langFrom, requireUser } from "@/lib/auth";
import { hit, limit, TOO_MANY } from "@/lib/ratelimit";
import { mailReady, sendMail } from "@/lib/mail";
import { maskEmail, newCode, unclaimed } from "@/lib/listings";
import { getDict } from "@/i18n/dict";
import { fill } from "@/i18n/config";

// { purpose: "claim" | "remove" }: sends a six-digit code to the address on an unclaimed page. Whoever can read it speaks for the business.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/listings/[id]/code">) => {
  const { purpose } = await req.json();
  if (purpose !== "claim" && purpose !== "remove") throw new HttpError(400, "Unknown action.");
  const user = purpose === "claim" ? await requireUser() : null;
  limit(req, "listing-code", 5, 60 * 60);
  const b = unclaimed(Number((await ctx.params).id));
  if (!b.email || !mailReady()) throw new HttpError(400, "There is no email address on this page. Send us a request instead.");
  // However many people ask, the business gets a handful of emails a day at most.
  if (process.env.RATE_LIMITS !== "off" && !hit(`listing-mail:${b.id}`, 6, 24 * 60 * 60)) throw new HttpError(429, TOO_MANY);
  const code = newCode(b.id, purpose, user?.id ?? 0);
  const m = getDict(langFrom(req)).listings.mail;
  await sendMail(b.email, fill(purpose === "claim" ? m.claimCodeSubject : m.removeCodeSubject, { brand: b.name, code }), fill(purpose === "claim" ? m.claimCodeBody : m.removeCodeBody, { brand: b.name, code }));
  return Response.json({ ok: true, to: maskEmail(b.email) });
});
