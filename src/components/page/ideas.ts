export type Has = { hours: boolean; prices: boolean; address: boolean; booking: boolean };

/** Questions to start with: only ones this page can answer. */
export const ideasFor = (has: Has, g: { ideas: Record<keyof Has, string> }) =>
  (["prices", "hours", "booking", "address"] as const).filter((k) => has[k]).map((k) => g.ideas[k]).slice(0, 3);
