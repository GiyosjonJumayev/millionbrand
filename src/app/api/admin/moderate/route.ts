import { handle, requireAdmin, HttpError } from "@/lib/auth";
import { moderate } from "@/lib/inventory";

export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const { placementId, decision, notes } = await req.json();
  if (decision !== "approved" && decision !== "rejected") throw new HttpError(400, "Choose approve or reject.");
  if (decision === "rejected" && !String(notes ?? "").trim()) throw new HttpError(400, "Please give the advertiser a reason.");
  moderate(admin.id, Number(placementId), decision, String(notes ?? "").slice(0, 1000));
  return Response.json({ ok: true });
});
