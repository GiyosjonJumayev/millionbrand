import { currentUser, handle } from "@/lib/auth";
import { limit } from "@/lib/ratelimit";
import { famousLike } from "@/lib/lookalike";
import { verifiedLike } from "@/lib/screening";

export const dynamic = "force-dynamic";

// Tells someone adding a brand that its name looks like a well-known one, before a reviewer does.
export const GET = handle(async (req: Request) => {
  limit(req, "name-check", 60, 10 * 60);
  const name = (new URL(req.url).searchParams.get("name") ?? "").slice(0, 80);
  if (name.trim().length < 2) return Response.json({ like: null });
  const user = await currentUser();
  return Response.json({ like: famousLike(name)[0] ?? verifiedLike(name, user?.id) });
});
