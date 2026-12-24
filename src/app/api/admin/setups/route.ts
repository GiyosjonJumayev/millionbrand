import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { beginSetup, setSetupRules } from "@/lib/setups";
import { tellSetupOwner } from "@/lib/notices";

// { action: "rules", price, days, free } sets the price; { action: "begin", business, note } starts on a page free, for an owner who asked in person.
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const b = await req.json();
  if (b.action === "rules") { setSetupRules(admin.id, b); return Response.json({ ok: true }); }
  if (b.action !== "begin") throw new HttpError(400, "Unknown action.");
  const s = beginSetup(admin, b.business, b.note);
  await tellSetupOwner(s, "begun");
  return Response.json({ id: s.id, brandId: s.brand_id });
});
