"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";

/** Under the name field: says when the name looks like a well-known brand. It never stops anyone. */
export function NameCheck({ name, saved }: { name: string; saved: string }) {
  const { t } = useI18n();
  const [like, setLike] = useState<{ name: string; brand: string } | null>(null);
  const q = name.trim();
  const ask = q.length > 1 && q !== saved.trim();
  useEffect(() => {
    if (!ask) return;
    const stop = new AbortController();
    const id = setTimeout(() => {
      fetch(`/api/brands/name-check?name=${encodeURIComponent(q)}`, { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : null)).then((j) => setLike(j?.like ? { name: q, brand: j.like } : null)).catch(() => {});
    }, 600);
    return () => { clearTimeout(id); stop.abort(); };
  }, [q, ask]);
  return (
    <div aria-live="polite">
      {ask && like?.name === q && <p className="mt-2 rounded-xl bg-amber-50 p-3 text-[15px] text-amber-950" data-testid="name-like">{fill(t.safety.nameLike, { brand: like.brand })}</p>}
    </div>
  );
}
