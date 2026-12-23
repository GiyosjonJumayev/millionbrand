import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { addListings, checkList, parseTable, readList } from "@/lib/listings";

// Multipart: "file" (.xlsx or CSV) or "text" (cells pasted from a spreadsheet), defaults for empty cells, and
// "save" = 1 to add the pages. Without it, the answer only says what would happen to each row.
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const form = await req.formData();
  const file = form.get("file");
  const text = String(form.get("text") ?? "");
  if (text.length > 5_000_000) throw new HttpError(400, "The list must be 5 MB or smaller.");
  if (!(file instanceof File && file.size) && !text.trim()) throw new HttpError(400, "Choose a file or paste your list.");
  const table = file instanceof File && file.size ? await readList(file) : parseTable(text);
  const def = Object.fromEntries(["category", "city", "country", "lang"].map((k) => [k, String(form.get(k) ?? "")]));
  const rows = checkList(table, def);
  if (form.get("save") === "1") return Response.json({ ok: true, ...addListings(admin.id, rows, String(form.get("source") ?? "")) });
  const good = rows.filter((r) => r.add);
  return Response.json({
    total: rows.length, add: good.length, skip: rows.length - good.length,
    sample: good.slice(0, 5).map((r) => ({ name: r.name, category: r.category, city: r.city, phone: r.phone })),
    issues: rows.filter((r) => r.issues.length).slice(0, 200).map((r) => ({ line: r.line, name: r.name, add: r.add, issues: r.issues })),
    moreIssues: Math.max(0, rows.filter((r) => r.issues.length).length - 200),
  });
});
