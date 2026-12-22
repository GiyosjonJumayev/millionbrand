import { db, audit } from "@/lib/db";
import { currentSessionHash, handle, HttpError, requireUser, sessionsOf } from "@/lib/auth";
import { deviceName } from "@/lib/security";

/** Lists where the account is signed in. Session ids are short prefixes of the token hash, never the token. */
export const GET = handle(async () => {
  const user = await requireUser();
  const mine = await currentSessionHash();
  return Response.json({
    sessions: sessionsOf(user.id).map((s) => ({
      id: s.token_hash.slice(0, 16), device: deviceName(s.ua), ip: s.ip, created_at: s.created_at, last_seen: s.last_seen, current: s.token_hash === mine,
    })),
  });
});

/** Signs out one session ({ id }) or every session but this one ({ others: true }). */
export const DELETE = handle(async (req: Request) => {
  const user = await requireUser();
  const mine = (await currentSessionHash()) ?? "";
  const { id, others } = await req.json().catch(() => ({}));
  const d = db();
  if (others) {
    const n = d.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").run(user.id, mine).changes;
    audit(user.id, "sessions_end_others", "user", user.id);
    return Response.json({ ok: true, ended: n });
  }
  const key = String(id ?? "");
  if (!/^[0-9a-f]{16}$/.test(key) || mine.startsWith(key)) throw new HttpError(400, "That session has already ended.");
  const n = d.prepare("DELETE FROM sessions WHERE user_id = ? AND substr(token_hash, 1, 16) = ?").run(user.id, key).changes;
  if (!n) throw new HttpError(404, "That session has already ended.");
  audit(user.id, "session_end", "user", user.id);
  return Response.json({ ok: true, ended: n });
});
