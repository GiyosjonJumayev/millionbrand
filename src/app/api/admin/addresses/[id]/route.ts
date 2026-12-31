import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { addressGone, declineAddress, saveRecords } from "@/lib/domains";
import { tellAddress } from "@/lib/notices";

// "records" passes the hosting's DNS records on to the owner, "decline" refuses the address, "gone" confirms that an unused one is off the hosting.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/addresses/[id]">) => {
  const admin = await requireAdmin();
  const id = Number((await ctx.params).id);
  const b = await req.json();
  if (b.action === "records") await tellAddress(saveRecords(admin.id, id, b), "records");
  else if (b.action === "decline") await tellAddress(declineAddress(admin.id, id, b.note), "declined");
  else if (b.action === "gone") addressGone(admin.id, id);
  else throw new HttpError(400, "Unknown action.");
  return Response.json({ ok: true });
});
