import { handle } from "@/lib/auth";
import { botCheck, limit } from "@/lib/ratelimit";
import { askRemoval, removeListing, unclaimed, useCode } from "@/lib/listings";

// No account needed. With the emailed "code" the page goes at once; otherwise an admin decides.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/listings/[id]/remove">) => {
  const id = Number((await ctx.params).id);
  const body = await req.json();
  botCheck(body);
  if (typeof body.code === "string") {
    limit(req, "remove-code", 20, 60 * 60);
    unclaimed(id);
    useCode(id, "remove", 0, body.code);
    removeListing(id, null, true);
    return Response.json({ ok: true, removed: true });
  }
  limit(req, "remove", 5, 60 * 60);
  askRemoval(id, body.contact, body.reason);
  return Response.json({ ok: true });
});
