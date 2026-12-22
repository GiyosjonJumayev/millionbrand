import { db } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";

// Daily numbers as a CSV file, for spreadsheets.
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/stats">) => {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 90));
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const rows = db().prepare("SELECT day, type, count FROM analytics_events WHERE brand_id = ? AND day >= ? ORDER BY day").all(brand!.id, since) as { day: string; type: string; count: number }[];
  const types = ["impression", "wall_click", "profile_view", "website_click", "contact_click"];
  const byDay = new Map<string, Record<string, number>>();
  for (const r of rows) byDay.set(r.day, { ...byDay.get(r.day), [r.type]: r.count });
  const csv = ["date," + types.join(","), ...[...byDay.entries()].map(([d, v]) => [d, ...types.map((t) => v[t] ?? 0)].join(","))].join("\n");
  return new Response(csv + "\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${brand!.slug}-stats.csv"` },
  });
});
