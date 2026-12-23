import { handle, requireUser } from "@/lib/auth";
import { limit } from "@/lib/ratelimit";
import { claimByCode, requestClaim } from "@/lib/listings";
import { sendClosed } from "@/lib/claimMail";
import { siteUrl } from "@/lib/mail";

// Multipart. With "code", the page is handed over at once; otherwise the details wait for an admin.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/listings/[id]/claim">) => {
  const user = await requireUser();
  const id = Number((await ctx.params).id);
  const form = await req.formData();
  if (form.has("code")) {
    limit(req, "claim-code", 20, 60 * 60, String(user.id));
    const { others, brand } = claimByCode(user, id, String(form.get("code")));
    await sendClosed(others, brand, siteUrl(req));
    return Response.json({ ok: true, brandId: id });
  }
  limit(req, "claim", 5, 60 * 60, String(user.id));
  await requestClaim(user, id, form);
  return Response.json({ ok: true, pending: true });
});
