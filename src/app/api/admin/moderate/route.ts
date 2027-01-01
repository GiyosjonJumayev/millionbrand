import { handle, requireAdmin, HttpError } from "@/lib/auth";
import { moderate } from "@/lib/inventory";
import { announceDecision } from "@/lib/notices";
import { returnMoney } from "@/lib/payments";
import { siteUrl } from "@/lib/mail";

export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const { placementId, decision, notes } = await req.json();
  if (decision !== "approved" && decision !== "rejected") throw new HttpError(400, "Choose approve or reject.");
  const why = String(notes ?? "").trim().slice(0, 1000);
  if (decision === "rejected" && !why) throw new HttpError(400, "Please give the brand owner a reason.");
  const refunds = moderate(admin.id, Number(placementId), decision, why);
  const manual = await returnMoney(refunds);
  await announceDecision(Number(placementId), decision, why, siteUrl(req));
  return Response.json({ ok: true, manual });
});
