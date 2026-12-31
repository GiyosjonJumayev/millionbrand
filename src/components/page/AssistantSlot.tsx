import { assistantReady } from "@/lib/assistant";
import type { Brand } from "@/lib/brands";
import { button, type Block, type Design } from "@/lib/design";
import { AssistantChat } from "./AssistantChat";
import { targetOf } from "./buttons";
import type { PageData } from "./types";

/** The assistant's button on a brand's page, on the main site and on the owner's own address alike. */
export function AssistantSlot({ brand: b, page, design, blocks }: { brand: Brand; page: PageData; design: Design; blocks: Block[] }) {
  if (!assistantReady(b)) return null;
  return (
    <AssistantChat brandId={b.id} name={b.name} raised={design.bar && design.layout !== "narrow"}
      has={{ hours: !!page.hours, prices: page.items.length > 0, address: !!page.address, booking: !!page.booking?.services.length }}
      steps={{ call: page.phone, order: page.orders && targetOf(button("order"), page, blocks) || "", book: targetOf(button("book"), page, blocks) ?? "" }} />
  );
}
