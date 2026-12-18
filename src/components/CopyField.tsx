"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";

/** Read-only text with a Copy button. */
export function CopyField({ id, value, label, multiline }: { id: string; value: string; label: string; multiline?: boolean }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(value);
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };
  return (
    <div>
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="flex gap-2">
        {multiline
          ? <textarea id={id} readOnly value={value} rows={4} className="input font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
          : <input id={id} readOnly value={value} className="input" onFocus={(e) => e.currentTarget.select()} />}
        <button type="button" className="btn btn-ghost shrink-0 self-start" onClick={copy}>{done ? t.owner.copied : t.owner.copy}</button>
      </div>
    </div>
  );
}
