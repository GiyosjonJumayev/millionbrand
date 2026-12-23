import { db, audit } from "@/lib/db";
import { LISTINGS_EMAIL } from "@/lib/listings";
import { handle, HttpError, requireAdmin, endAllSessions } from "@/lib/auth";

// Suspend or reactivate an account. Suspending signs the person out everywhere.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/users/[id]">) => {
  const admin = await requireAdmin();
  const id = Number((await ctx.params).id);
  const { status } = await req.json();
  if (status !== "active" && status !== "suspended") throw new HttpError(400, "Unknown action.");
  if (id === admin.id) throw new HttpError(400, "You can't change your own account here.");
  const u = db().prepare("SELECT role, email FROM users WHERE id = ?").get(id) as { role: string; email: string } | undefined;
  if (!u || u.email === LISTINGS_EMAIL) throw new HttpError(404, "Not available.");
  db().prepare("UPDATE users SET status = ? WHERE id = ?").run(status, id);
  if (status === "suspended") endAllSessions(id);
  audit(admin.id, status === "suspended" ? "suspend" : "reactivate", "user", id);
  return Response.json({ ok: true });
});
