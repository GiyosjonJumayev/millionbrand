import { inventoryStats } from "@/lib/inventory";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(inventoryStats());
}
