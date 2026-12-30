import { after } from "next/server";
import { handle, HttpError, langFrom, requireUser, type User } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { IMPORTS_A_DAY } from "@/lib/config";
import { applyImport, readImport, readSource, type ImportPick } from "@/lib/importer";
import { hit, limit } from "@/lib/ratelimit";
import { beingSetUp, touchSetup } from "@/lib/setups";
import { canManage } from "@/lib/team";
import { aiOn, translateLater } from "@/lib/translate";
import { tError } from "@/i18n/dict";

export const maxDuration = 300;

async function owned(ctx: RouteContext<"/api/brands/[id]/import">) {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  if (user.role !== "admin" && beingSetUp(brand.id)) throw new HttpError(409, "Our team is working on this page right now. You can change it as soon as they finish.");
  return { user, brand };
}

/** Each reading costs us money, so it is counted per person, whatever network they are on. */
function spend(user: User) {
  if (process.env.RATE_LIMITS === "off") return;
  if (!hit(`import:${user.id}`, user.role === "admin" ? 200 : IMPORTS_A_DAY, 24 * 60 * 60)) throw new HttpError(429, "You have used today's imports. Please try again tomorrow.");
}

// Reads what the owner sent: multipart "files" (pictures, PDFs) and "text". Changes nothing. The answer comes as lines of
// JSON while the reading goes on, so a slow phone connection isn't dropped: { n } products so far, then { done } or { error }.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/import">) => {
  const { user, brand } = await owned(ctx);
  if (!aiOn()) throw new HttpError(503, "The AI helper is not switched on for this site.");
  const src = await readSource(await req.formData());
  spend(user);
  const lang = langFrom(req), stop = new AbortController(), enc = new TextEncoder();
  let beat: ReturnType<typeof setInterval>;
  const body = new ReadableStream<Uint8Array>({
    async start(out) {
      let n = 0;
      const say = (o: object) => { if (!stop.signal.aborted) out.enqueue(enc.encode(JSON.stringify(o) + "\n")); };
      say({ n });
      beat = setInterval(() => say({ n }), 10_000);
      try {
        say({ done: await readImport(brand, src, (x) => say({ n: (n = x) }), stop.signal) });
      } catch (e) {
        if (!(e instanceof HttpError)) console.error(JSON.stringify({ level: "error", time: new Date().toISOString(), message: `import: ${e instanceof Error ? e.stack : e}` }));
        say({ error: tError(e instanceof HttpError ? e.message : "Something went wrong. Please try again.", lang) });
      }
      clearInterval(beat);
      if (!stop.signal.aborted) out.close();
    },
    // The owner left or pressed stop: stop paying for the answer too.
    cancel() { clearInterval(beat); stop.abort(); },
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});

// Saves what the owner ticked: multipart "data" (JSON: fields, items, photos, sections) and the photos it names.
export const PUT = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/import">) => {
  const { user, brand } = await owned(ctx);
  limit(req, "import-save", user.role === "admin" ? 300 : 30, 60 * 60, String(user.id));
  const form = await req.formData();
  const pick = JSON.parse(String(form.get("data") ?? "{}")) as ImportPick;
  const saved = await applyImport(user, brand, pick ?? {}, (key) => { const f = key && form.get(key); return f instanceof File && f.size ? f : null; });
  touchSetup(user, brand.id);
  after(() => translateLater(brand.id));
  return Response.json(saved);
});
