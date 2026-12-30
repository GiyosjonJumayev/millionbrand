import { handle, requireAdmin } from "@/lib/auth";
import { saveBankSettings } from "@/lib/bank";

// Our company's bank details and the rules for paying by transfer.
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  saveBankSettings(admin.id, await req.json());
  return Response.json({ ok: true });
});
