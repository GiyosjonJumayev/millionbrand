/** A dictionary with any part left out: for draft languages that fall back to another one. */
export type Partial2<T> = { [K in keyof T]?: T[K] extends string | readonly unknown[] ? T[K] : Partial2<T[K]> };

/** Fills what `part` leaves out from `base`. Arrays and strings are replaced whole. */
export function overlay<T>(base: T, part: Partial2<T>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(part as Record<string, unknown>)) {
    if (v === undefined) continue;
    const b = (base as Record<string, unknown>)[k];
    out[k] = v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" ? overlay(b, v as Partial2<typeof b>) : v;
  }
  return out as T;
}
