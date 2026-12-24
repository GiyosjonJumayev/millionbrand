import fs from "node:fs";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { filesOf, setupById, setupFilePath } from "@/lib/setups";

// A photo or PDF the owner sent for the set-up: only for the brand's own people and admins. PDFs download.
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/setups/[id]/files/[file]">) => {
  const user = await requireUser();
  const { id, file } = await ctx.params;
  const s = setupById(Number(id));
  const f = s && canManage(user, brandById(s.brand_id)) ? filesOf(s.id).find((x) => x.id === Number(file)) : undefined;
  if (!f || !fs.existsSync(setupFilePath(f))) throw new HttpError(404, "Not available.");
  const pdf = f.type === "application/pdf";
  return new Response(new Uint8Array(fs.readFileSync(setupFilePath(f))), {
    headers: {
      "Content-Type": f.type,
      "Content-Disposition": `${pdf ? "attachment" : "inline"}; filename="file-${f.id}.${pdf ? "pdf" : "webp"}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
});
