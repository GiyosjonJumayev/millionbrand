import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { addMessage, askForPayment, declineSetup, finishSetup, giveSetup, setupById, startSetup, useFile } from "@/lib/setups";
import { tellSetupOwner } from "@/lib/notices";
import { returnMoney } from "@/lib/payments";

// The admin's side of a page set-up: { action, text?, fileId?, as? }.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/setups/[id]">) => {
  const admin = await requireAdmin();
  const s = setupById(Number((await ctx.params).id));
  if (!s) throw new HttpError(404, "Not available.");
  const { action, text, fileId, as } = await req.json();
  switch (action) {
    case "free": giveSetup(admin, s); await tellSetupOwner(s, "free"); break;
    case "price": askForPayment(admin, s); await tellSetupOwner(s, "price"); break;
    case "start": startSetup(admin, s); break;
    case "ready": finishSetup(admin, s); await tellSetupOwner(s, "ready"); break;
    case "message": await tellSetupOwner(s, "message", addMessage(admin, s, true, text)); break;
    case "file": await useFile(admin, s, Number(fileId), as === "cover" ? "cover" : "photo"); break;
    case "decline": {
      const reason = String(text ?? "").trim().slice(0, 1000);
      if (!reason) throw new HttpError(400, "Please write the owner a reason.");
      const payments = declineSetup(admin, s, reason);
      const manual = await returnMoney(payments);
      await tellSetupOwner(s, payments.length ? "refunded" : "declined", reason);
      return Response.json({ ok: true, manual });
    }
    default: throw new HttpError(400, "Unknown action.");
  }
  return Response.json({ ok: true });
});
