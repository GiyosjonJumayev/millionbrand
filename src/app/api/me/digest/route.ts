import { handle, HttpError, requireUser } from "@/lib/auth";
import { setDigest } from "@/lib/digest";

// { on: boolean }: the signed-in person's weekly summary.
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const { on } = await req.json();
  if (typeof on !== "boolean") throw new HttpError(400, "Unknown action.");
  setDigest(user.id, on);
  return Response.json({ ok: true, on });
});
