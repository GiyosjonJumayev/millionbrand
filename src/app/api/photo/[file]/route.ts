import fs from "node:fs";
import path from "node:path";
import { UPLOAD_DIR } from "@/lib/db";
import { PHOTO_NAME } from "@/lib/pages";

// Brand page photos and covers. Names are random and never reused, so they can be cached forever.
export async function GET(_req: Request, ctx: RouteContext<"/api/photo/[file]">) {
  const { file } = await ctx.params;
  if (!PHOTO_NAME.test(file)) return new Response("Not found", { status: 404 });
  const full = path.join(UPLOAD_DIR, file);
  if (!fs.existsSync(full)) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(full), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
