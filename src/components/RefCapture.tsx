"use client";

import { useEffect } from "react";

const CODE = /^[A-Za-z0-9]{4,12}$/;

/** Remembers an invite or sales agent code from ?ref= for 30 days, so sign-up can credit that person. */
export function RefCapture() {
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref && CODE.test(ref)) localStorage.setItem("mb_ref", JSON.stringify({ ref, at: Date.now() }));
  }, []);
  return null;
}

export function storedRef(): string | undefined {
  try {
    // A form on the page the link opened can ask before the code is saved.
    const now = new URLSearchParams(window.location.search).get("ref");
    if (now && CODE.test(now)) return now;
    const v = JSON.parse(localStorage.getItem("mb_ref") || "null") as { ref: string; at: number } | null;
    return v && Date.now() - v.at < 30 * 864e5 ? v.ref : undefined;
  } catch {
    return undefined;
  }
}
