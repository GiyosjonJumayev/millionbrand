import fs from "node:fs";
import { db, audit } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { documentPath, type Verification } from "@/lib/verification";

// Admins only. Sent as a download with a fixed type so the browser never runs it as a page.
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/admin/verifications/[id]/file">) => {
  const admin = await requireAdmin();
  const id = Number((await ctx.params).id);
  const v = db().prepare("SELECT * FROM brand_verifications WHERE id = ?").get(id) as Verification | undefined;
  if (!v || !fs.existsSync(documentPath(v))) throw new HttpError(404, "Not available.");
  audit(admin.id, "verification_document_viewed", "brand", v.brand_id, { request: id });
  const ext = v.file.split(".").pop();
  return new Response(new Uint8Array(fs.readFileSync(documentPath(v))), {
    headers: {
      "Content-Type": v.file_type,
      "Content-Disposition": `inline; filename="verification-${id}.${ext}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
});
