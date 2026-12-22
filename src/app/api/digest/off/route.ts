import { turnOffByToken } from "@/lib/digest";
import { langFrom } from "@/lib/auth";

// The link at the bottom of every weekly summary: switches it off without signing in.
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const done = turnOffByToken(t);
  const lang = langFrom(req);
  return new Response(null, { status: 303, headers: { Location: `/${lang}/dashboard/digest?off=${done ? "1" : "0"}`, "Cache-Control": "no-store" } });
}
