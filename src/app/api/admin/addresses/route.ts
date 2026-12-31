import { handle, requireAdmin } from "@/lib/auth";
import { setAddressPlaces } from "@/lib/domains";

// { places }: how many owners' web addresses our hosting holds.
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  setAddressPlaces(admin.id, (await req.json()).places);
  return Response.json({ ok: true });
});
