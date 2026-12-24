import { addAgent, addShop, recordPayout, setAgentActive, setAgentPercent, setAgentRules, undoPayout } from "@/lib/agents";
import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { tellAgentPaid } from "@/lib/notices";

// Sales agents: the general rules, who is an agent, their rate, shops added by hand, and payments made to them.
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const b = await req.json();
  const id = Number(b.id);
  switch (b.action) {
    case "rules": setAgentRules(admin.id, b); break;
    case "add": return Response.json(addAgent(admin.id, b));
    case "percent": setAgentPercent(admin.id, id, b.percent); break;
    case "start": case "stop": setAgentActive(admin.id, id, b.action === "start"); break;
    case "shop": addShop(admin.id, id, b.account); break;
    case "pay": {
      const p = recordPayout(admin.id, id, b);
      await tellAgentPaid(id, p.cents);
      break;
    }
    case "undo": undoPayout(admin.id, id, b.payoutId); break;
    default: throw new HttpError(400, "Unknown action.");
  }
  return Response.json({ ok: true });
});
