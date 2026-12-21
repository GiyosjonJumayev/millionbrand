import { handle, requireUser } from "@/lib/auth";
import { updateLead } from "@/lib/leads";

// The owner sets a lead's status (new, contacted, won, lost) or note.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/leads/[id]">) => {
  const user = await requireUser();
  updateLead(user.id, Number((await ctx.params).id), await req.json());
  return Response.json({ ok: true });
});
