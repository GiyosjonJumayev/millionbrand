import { handleClick } from "@/lib/click";
import { isEnabled } from "@/lib/payments";

// Click SHOP API endpoint, for both Prepare and Complete. Register this URL in the Click
// merchant cabinet as both the prepare and the complete address.
export async function POST(req: Request) {
  if (!isEnabled("click")) return new Response("Not found", { status: 404 });
  const form = Object.fromEntries(new URLSearchParams(await req.text())) as Record<string, string>;
  return Response.json(handleClick(form));
}
