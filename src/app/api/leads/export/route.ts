import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/auth";
import { leadsFor } from "@/lib/leads";

// All leads as CSV, for a spreadsheet. Cells that start with = + - @ are quoted with ' so spreadsheets don't run them.
export const GET = handle(async (req: NextRequest) => {
  const user = await requireUser();
  const p = req.nextUrl.searchParams;
  const rows = leadsFor(user.id, { kind: p.get("kind") ?? "", status: p.get("status") ?? "", brand: Number(p.get("brand")) || undefined, limit: 5000 });
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["id", "date", "brand", "kind", "status", "name", "email", "phone", "message", "note"];
  const lines = rows.map((r) => [r.id, r.created_at, r.brand, r.kind, r.status, r.name, r.email, r.phone, r.message, r.note].map(cell).join(","));
  return new Response("\uFEFF" + [head.join(","), ...lines].join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
});
