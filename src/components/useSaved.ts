"use client";

import { useCallback, useSyncExternalStore } from "react";

// Saved brands live in this browser only (no account needed), as a list of slugs.
const KEY = "mb_saved";
const listeners = new Set<() => void>();
let cache: string | null = null;

const read = () => {
  if (typeof window === "undefined") return "[]";
  cache ??= localStorage.getItem(KEY) ?? "[]";
  return cache;
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = null; fn(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(fn); window.removeEventListener("storage", onStorage); };
};

export function useSaved() {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  const list: string[] = (() => { try { return JSON.parse(raw); } catch { return []; } })();
  const toggle = useCallback((slug: string) => {
    const cur: string[] = JSON.parse(read());
    const next = cur.includes(slug) ? cur.filter((s) => s !== slug) : [slug, ...cur].slice(0, 100);
    cache = JSON.stringify(next);
    localStorage.setItem(KEY, cache);
    listeners.forEach((l) => l());
  }, []);
  return { list, has: (slug: string) => list.includes(slug), toggle };
}
