import { handle, requireUser } from "@/lib/auth";
import { exportAccount } from "@/lib/account";
import { limit } from "@/lib/ratelimit";

// Everything kept about the signed-in person, as a JSON download.
export const GET = handle(async (req: Request) => {
  const user = await requireUser();
  limit(req, "export", 10, 60 * 60);
  const body = JSON.stringify(exportAccount(user.id), null, 2);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="million-brands-account-${user.id}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
