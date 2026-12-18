"use client";

import { useEffect } from "react";

/** Remembers an invite code from ?ref= for 30 days, so sign-up can credit the person who invited. */
export function RefCapture() {
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref && /^[A-Za-z0-9]{4,12}$/.test(ref)) localStorage.setItem("mb_ref", JSON.stringify({ ref, at: Date.now() }));
  }, []);
  return null;
}

export function storedRef(): string | undefined {
  try {
    const v = JSON.parse(localStorage.getItem("mb_ref") || "null") as { ref: string; at: number } | null;
    return v && Date.now() - v.at < 30 * 864e5 ? v.ref : undefined;
  } catch {
    return undefined;
  }
}
