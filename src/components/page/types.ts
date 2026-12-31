import type { Block, ButtonKind, Design } from "@/lib/design";
import type { ShopItem } from "@/components/Catalog";
import type { PublicBooking } from "@/lib/bookingRules";

/** Everything a brand page shows, ready to draw. The same data feeds the public page and the editor's preview. */
export type PageData = {
  id: number; slug: string; name: string; color: string; logo: string; cover: string | null;
  live: boolean; unclaimed: boolean; verified: boolean; sample: boolean;
  category: string; categoryHref: string; city: string; cityHref: string; country: string;
  tagline: string; about: string; aboutLang: string; notes: { text: string; auto: boolean }[];
  website: string; email: string; phone: string; address: string; whatsapp: string; hours: string;
  /** Address, city and country in one line, for maps. */
  place: string; mapHref: string;
  socials: [string, string][];
  photos: { file: string; url: string; caption: string; w: number; h: number }[];
  items: ShopItem[]; orders: boolean;
  /** Set when the owner has switched booking on. */
  booking: PublicBooking | null;
  rating: { avg: number; count: number };
  /** Opens our Telegram bot to follow the brand; empty when that isn't possible. `following`: the signed-in visitor already does. */
  follow: string; following: boolean;
  onWall: boolean; wallHref: string;
};

/** Parts drawn by the server, passed in ready-made. */
export type PageSlots = { offers?: React.ReactNode; reviews?: React.ReactNode; assistant?: React.ReactNode; edit?: React.ReactNode };

/** A button with its text and target worked out. `href` is empty for actions on the page itself. */
export type ReadyButton = { id: string; kind: ButtonKind; label: string; long: string; href: string };

export type ViewProps = { page: PageData; design: Design; blocks: Block[]; slots?: PageSlots };
