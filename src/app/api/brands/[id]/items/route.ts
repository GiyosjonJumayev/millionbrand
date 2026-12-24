import { after } from "next/server";
import { translateLater } from "@/lib/translate";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { touchSetup } from "@/lib/setups";
import { createItem, deleteItem, orderCatalog, setAvailable, setOrdersOn, updateItem } from "@/lib/catalog";

async function owned(ctx: RouteContext<"/api/brands/[id]/items">) {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  return { user, brand };
}

const parse = (v: FormDataEntryValue | null) => { try { return JSON.parse(String(v ?? "{}")); } catch { throw new HttpError(400, "Unknown action."); } };

// Multipart: "data" (the item as JSON), optional "photo", and "id" to change an existing item.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/items">) => {
  const { user, brand } = await owned(ctx);
  limit(req, "item", user.role === "admin" ? 1000 : 120, 60 * 60, String(user.id));
  const form = await req.formData();
  const data = parse(form.get("data"));
  const photo = form.get("photo");
  const file = photo instanceof File && photo.size ? photo : null;
  const id = Number(form.get("id"));
  after(() => translateLater(brand.id));
  touchSetup(user, brand.id);
  if (id) { await updateItem(brand, user.id, id, data, file); return Response.json({ id }); }
  return Response.json({ id: await createItem(brand, user.id, data, file) });
});

// JSON: { order: [ids] } reorders; { id, available } marks one item sold out or back; { ordersOn } turns order requests on or off.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/items">) => {
  const { user, brand } = await owned(ctx);
  const body = await req.json();
  if (Array.isArray(body.order)) orderCatalog(brand.id, body.order);
  else if (typeof body.ordersOn === "boolean") setOrdersOn(brand, user.id, body.ordersOn);
  else if (body.id !== undefined && body.available !== undefined) setAvailable(brand.id, Number(body.id), !!body.available);
  else throw new HttpError(400, "Unknown action.");
  return Response.json({ ok: true });
});

export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/items">) => {
  const { user, brand } = await owned(ctx);
  deleteItem(brand.id, user.id, Number(new URL(req.url).searchParams.get("id")));
  return Response.json({ ok: true });
});
