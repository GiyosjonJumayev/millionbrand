import fs from "node:fs";
import { audit } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { backupNow, backupPath } from "@/lib/ops";
import { limit } from "@/lib/ratelimit";

/** Makes a backup now. */
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  limit(req, "backup", 10, 60 * 60, String(admin.id));
  const b = await backupNow();
  audit(admin.id, "backup", "system", null, { name: b.name });
  return Response.json(b);
});

/** Downloads one backup by its exact file name. */
export const GET = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const name = new URL(req.url).searchParams.get("name") ?? "";
  const file = backupPath(name);
  if (!file) throw new HttpError(404, "Not found.");
  audit(admin.id, "backup_download", "system", null, { name });
  return new Response(fs.readFileSync(file), {
    headers: { "Content-Type": "application/vnd.sqlite3", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
});
