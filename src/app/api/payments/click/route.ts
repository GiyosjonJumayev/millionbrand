import { revalidatePath } from "next/cache";
import { handleClick } from "@/lib/click";
import { isEnabled } from "@/lib/payments";
import { watchPayments } from "@/lib/problems";

// Click SHOP API endpoint, for both Prepare and Complete. Register this URL in the Click
// merchant cabinet as both the prepare and the complete address.
export async function POST(req: Request) {
  if (!isEnabled("click")) return new Response("Not found", { status: 404 });
  const form = Object.fromEntries(new URLSearchParams(await req.text())) as Record<string, string>;
  const res = await watchPayments("Click", () => handleClick(form));
  revalidatePath("/[lang]", "page"); // a paid upgrade can change the home page
  return Response.json(res);
}
