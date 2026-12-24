import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { decideClaim, decideRemoval, deleteBatch, removeListing, undoClaim } from "@/lib/listings";
import { sendApproved, sendClosed, sendRejected, warnListed } from "@/lib/claimMail";
import { siteUrl } from "@/lib/mail";

// Everything an admin decides about starter pages: { action, id, ... }.
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const { action, id: rawId, decision, reason } = await req.json();
  const id = Number(rawId);
  const site = siteUrl(req);
  if (action === "claim") {
    if (decision !== "approved" && decision !== "rejected") throw new HttpError(400, "Choose approve or reject.");
    const why = String(reason ?? "").trim().slice(0, 1000);
    if (decision === "rejected" && !why) throw new HttpError(400, "Please give a reason.");
    const { claim, brand, others } = decideClaim(admin.id, id, decision, why);
    if (decision === "approved") {
      await sendApproved(claim.user_id, brand, site);
      await warnListed(brand, claim.user_id, site);
      await sendClosed(others, brand, site);
    } else await sendRejected(claim.user_id, brand, why, site);
  } else if (action === "removal") {
    if (decision !== "remove" && decision !== "keep") throw new HttpError(400, "Unknown action.");
    decideRemoval(admin.id, id, decision === "remove");
  } else if (action === "delete") removeListing(id, admin.id, false);
  else if (action === "deleteBatch") return Response.json({ ok: true, deleted: deleteBatch(admin.id, id) });
  else if (action === "undoClaim") undoClaim(admin.id, id);
  else throw new HttpError(400, "Unknown action.");
  return Response.json({ ok: true });
});
