import { handle, requireUser } from "@/lib/auth";
import { setLeadAlerts } from "@/lib/leads";

// Which leads come as Telegram alerts: all, messages only, or none.
export const PUT = handle(async (req: Request) => {
  const user = await requireUser();
  setLeadAlerts(user.id, (await req.json()).alerts);
  return Response.json({ ok: true });
});
