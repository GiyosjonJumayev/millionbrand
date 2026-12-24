"use client";

import { useCallback, useState } from "react";
import type { Block, Design } from "@/lib/design";

export type Draft = { design: Design; blocks: Block[]; hours: string; whatsapp: string };
type History = { past: Draft[]; now: Draft; future: Draft[]; key: string; at: number };

/** The page being edited, with undo and redo. Quick changes to one field (typing, dragging a colour) undo as one step. */
export function useDraft(first: Draft) {
  const [h, setH] = useState<History>({ past: [], now: first, future: [], key: "", at: 0 });
  const [saved, setSaved] = useState(first);
  const change = useCallback((fn: (d: Draft) => Draft, key = "") => {
    setH((s) => {
      const at = Date.now();
      const same = !!key && key === s.key && at - s.at < 1200;
      return { past: same ? s.past : [...s.past.slice(-60), s.now], now: fn(s.now), future: [], key, at };
    });
  }, []);
  const undo = () => setH((s) => (s.past.length ? { past: s.past.slice(0, -1), now: s.past[s.past.length - 1], future: [s.now, ...s.future], key: "", at: 0 } : s));
  const redo = () => setH((s) => (s.future.length ? { past: [...s.past, s.now], now: s.future[0], future: s.future.slice(1), key: "", at: 0 } : s));
  return { draft: h.now, change, undo, redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0, dirty: h.now !== saved, markSaved: setSaved };
}
export type Change = ReturnType<typeof useDraft>["change"];
