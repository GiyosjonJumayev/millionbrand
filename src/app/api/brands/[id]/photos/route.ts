import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { touchSetup } from "@/lib/setups";
import { addPhoto, captionPhoto, deletePhoto, orderPhotos, removeCover, setCover } from "@/lib/pages";

async function owned(req: Request, ctx: RouteContext<"/api/brands/[id]/photos">) {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  return { user, brand };
}

// Multipart upload: "photo" file and optional "caption", or "cover" file for the page banner.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/photos">) => {
  const { user, brand } = await owned(req, ctx);
  limit(req, "photo", user.role === "admin" ? 600 : 60, 60 * 60, String(user.id));
  const form = await req.formData();
  touchSetup(user, brand.id);
  const cover = form.get("cover"), photo = form.get("photo");
  if (cover instanceof File && cover.size) return Response.json({ cover: await setCover(brand, user.id, cover) });
  if (photo instanceof File && photo.size) return Response.json({ id: await addPhoto(brand, user.id, photo, form.get("caption")) });
  throw new HttpError(400, "Choose a photo to upload.");
});

// JSON: { id, caption } renames one photo; { order: [ids] } reorders them.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/photos">) => {
  const { brand } = await owned(req, ctx);
  const body = await req.json();
  if (Array.isArray(body.order)) orderPhotos(brand.id, body.order);
  else captionPhoto(brand.id, Number(body.id), body.caption);
  return Response.json({ ok: true });
});

// ?id=N deletes a photo; ?cover=1 removes the cover.
export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/photos">) => {
  const { user, brand } = await owned(req, ctx);
  const p = new URL(req.url).searchParams;
  if (p.get("cover")) removeCover(brand, user.id);
  else deletePhoto(brand.id, user.id, Number(p.get("id")));
  return Response.json({ ok: true });
});
