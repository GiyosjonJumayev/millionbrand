import { db } from "./db";

/** The wall's version: database triggers bump it whenever what the wall shows changes (db.ts). */
export const wallVersion = () => (db().prepare("SELECT value FROM counters WHERE key = 'wall'").get() as { value: number }).value;

const g = globalThis as typeof globalThis & { __mbmemo?: Map<string, { at: string; v: unknown }> };

/**
 * Remembers a result until the wall changes. For queries over every brand (counts, newest,
 * brand of the day) that every visitor's home page needs: one database read per change
 * instead of one per visitor.
 */
export function perWallVersion<T>(name: string, fn: () => T, extra = ""): T {
  const memo = (g.__mbmemo ??= new Map());
  const at = `${wallVersion()}|${extra}`;
  const hit = memo.get(name);
  if (hit && hit.at === at) return hit.v as T;
  const v = fn();
  memo.set(name, { at, v });
  return v;
}

let lastSweep = 0;
/** Runs a sweep at most every `ms` milliseconds, for housekeeping on busy read paths. */
export function throttled(fn: () => void, ms = 10_000) {
  if (Date.now() - lastSweep < ms) return;
  lastSweep = Date.now();
  fn();
}
