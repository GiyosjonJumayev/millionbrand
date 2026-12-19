import { revalidatePath } from "next/cache";
import { handlePayme } from "@/lib/payme";
import { isEnabled } from "@/lib/payments";

// Payme Merchant API endpoint. Register this URL in the Payme merchant cabinet.
export async function POST(req: Request) {
  if (!isEnabled("payme")) return new Response("Not found", { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: { ru: "Ошибка разбора", uz: "Tahlil xatosi", en: "Parse error" } } });
  const res = handlePayme(req.headers.get("authorization"), body);
  revalidatePath("/[lang]", "page"); // a paid upgrade can change the home page
  return Response.json(res);
}
