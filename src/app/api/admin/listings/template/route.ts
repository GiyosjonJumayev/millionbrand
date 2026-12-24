import { handle, langFrom, requireAdmin } from "@/lib/auth";
import { template } from "@/lib/listings";

/** An empty list with the column names and one example row, in the admin's language. */
export const GET = handle(async (req: Request) => {
  await requireAdmin();
  return new Response(template(langFrom(req)), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="businesses.csv"', "Cache-Control": "no-store" },
  });
});
