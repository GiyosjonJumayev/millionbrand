import { destroySession, handle, requireUser } from "@/lib/auth";
import { deleteAccount } from "@/lib/account";
import { limit } from "@/lib/ratelimit";

// { password } or, for accounts made through Telegram, { telegramOnly: true }: closes the signed-in person's account.
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  limit(req, "account-delete", 5, 60 * 60);
  const { password, telegramOnly } = await req.json();
  deleteAccount(user.id, { password: typeof password === "string" ? password : undefined, telegramOnly: telegramOnly === true });
  await destroySession();
  return Response.json({ ok: true });
});
