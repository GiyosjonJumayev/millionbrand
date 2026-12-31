import { answerMissed, assistantFailed, dismissMissed, saveAssistant, tryAssistant } from "@/lib/assistant";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { ASSISTANT_TRIES_A_DAY } from "@/lib/config";
import { hit, limit } from "@/lib/ratelimit";
import { canManage } from "@/lib/team";
import { aiOn } from "@/lib/translate";

export const maxDuration = 120;

async function owned(ctx: RouteContext<"/api/brands/[id]/assistant">) {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  return { user, brand };
}

// Saves { on, notes }.
export const PUT = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/assistant">) => {
  const { user, brand } = await owned(ctx);
  limit(req, "assistant-settings", 120, 60 * 60, String(user.id));
  return Response.json(saveAssistant(brand, user.id, await req.json()));
});

// { text, notes, history, lang }: the owner tries the assistant. Costs money on every plan, so it is counted.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/assistant">) => {
  const { user, brand } = await owned(ctx);
  if (!aiOn()) throw new HttpError(503, "The AI helper is not switched on for this site.");
  const body = await req.json(), day = 24 * 60 * 60;
  if (process.env.RATE_LIMITS !== "off" && !(hit(`assistant-try:${user.id}`, user.role === "admin" ? 200 : ASSISTANT_TRIES_A_DAY, day) && hit("assistant-try", 500, day)))
    throw new HttpError(429, "You have used today's test questions. Please try again tomorrow.");
  return Response.json(await tryAssistant(brand, body).catch((e) => assistantFailed(e, "/api/brands/assistant")));
});

// { id, answer } adds an answer to a question the page didn't cover; { id } alone takes it off the list.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/assistant">) => {
  const { user, brand } = await owned(ctx);
  limit(req, "assistant-settings", 120, 60 * 60, String(user.id));
  const { id, answer } = await req.json();
  if (answer === undefined) { dismissMissed(brand.id, Number(id)); return Response.json({ ok: true }); }
  return Response.json({ ok: true, notes: answerMissed(brand, user.id, Number(id), answer) });
});
