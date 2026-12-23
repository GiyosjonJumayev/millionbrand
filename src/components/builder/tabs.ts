export const TABS = ["type", "sections", "look", "buttons", "photos", "adverts", "plan"] as const;
export type Tab = (typeof TABS)[number];
