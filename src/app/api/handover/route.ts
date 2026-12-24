import { handle, requireUser } from "@/lib/auth";
import { acceptHandover } from "@/lib/gifts";
import { limit } from "@/lib/ratelimit";

// { token }: the signed-in person becomes the owner of the brand the link is for.
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  limit(req, "handover", 20, 60 * 60);
  const { token } = await req.json();
  return Response.json(acceptHandover(user, String(token ?? "")));
});
