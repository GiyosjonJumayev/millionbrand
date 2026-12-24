/** Sizes of the ready-made pictures: a square post for channels and feeds, and a full-screen story. */
export const SHARE_SIZES = { post: { w: 1080, h: 1080 }, story: { w: 1080, h: 1920 } } as const;
export type ShareFormat = keyof typeof SHARE_SIZES;
export const SHARE_FORMATS = Object.keys(SHARE_SIZES) as ShareFormat[];
export const isShareFormat = (v: unknown): v is ShareFormat => typeof v === "string" && Object.hasOwn(SHARE_SIZES, v);
