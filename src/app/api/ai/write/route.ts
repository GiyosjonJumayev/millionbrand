import { handle, requireUser } from "@/lib/auth";
import { limit } from "@/lib/ratelimit";
import { writeAbout } from "@/lib/assist";

export const maxDuration = 120;

// Drafts a tagline and "about" text from a few facts: { name, category, city, tagline, description, notes, lang }.
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  limit(req, "ai", 30, 60 * 60, String(user.id));
  return Response.json(await writeAbout(await req.json()));
});
