import fs from "node:fs";
import path from "node:path";
import { brandById } from "@/lib/brands";
import { initialsSvg } from "@/lib/logo";
import { UPLOAD_DIR } from "@/lib/db";

export async function GET(_req: Request, ctx: RouteContext<"/api/logo/[id]">) {
  const { id } = await ctx.params;
  const b = brandById(Number(id));
  if (!b) return new Response("Not found", { status: 404 });
  if (!b.logo_file) return new Response(initialsSvg(b.name, b.color), {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" },
  });
  const file = path.join(UPLOAD_DIR, path.basename(b.logo_file));
  if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
  const type = file.endsWith(".svg") ? "image/svg+xml" : "image/webp";
  return new Response(fs.readFileSync(file), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
