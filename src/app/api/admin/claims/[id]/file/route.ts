import fs from "node:fs";
import { db, audit } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { documentPath } from "@/lib/verification";
import type { Claim } from "@/lib/listings";

// Admins only: the document sent with a claim, with a fixed type so the browser never runs it as a page.
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/admin/claims/[id]/file">) => {
  const admin = await requireAdmin();
  const c = db().prepare("SELECT * FROM brand_claims WHERE id = ?").get(Number((await ctx.params).id)) as Claim | undefined;
  if (!c?.file || !fs.existsSync(documentPath({ file: c.file }))) throw new HttpError(404, "Not available.");
  audit(admin.id, "claim_document_viewed", "brand", c.brand_id, { claim: c.id });
  return new Response(new Uint8Array(fs.readFileSync(documentPath({ file: c.file }))), {
    headers: {
      "Content-Type": c.file_type ?? "application/octet-stream",
      "Content-Disposition": `inline; filename="claim-${c.id}.${c.file.split(".").pop()}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
});
