import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/db";
import { closeProblem, sendTest } from "@/lib/problems";
import { limit } from "@/lib/ratelimit";

/** Sends the admin a test message the way a real one would go. */
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  limit(req, "alert-test", 10, 60 * 60);
  return Response.json({ via: await sendTest(admin.id) });
});

/** The admin says a problem is fixed. If it comes back, it counts as new. */
export const PATCH = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const id = Number((await req.json()).id);
  if (!closeProblem(id)) throw new HttpError(404, "Not available.");
  audit(admin.id, "problem_fixed", "problem", id);
  return Response.json({ ok: true });
});
