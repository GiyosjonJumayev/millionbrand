import { handle, HttpError } from "@/lib/auth";
import { track } from "@/lib/brands";

// Lightweight, anonymous counters. Batched from the client.
export const POST = handle(async (req: Request) => {
  const { ids, type } = await req.json();
  if (!Array.isArray(ids)) throw new HttpError(400, "ids must be an array");
  track(ids.map(Number).filter(Number.isInteger), String(type));
  return Response.json({ ok: true });
});
