"use client";

import { useI18n } from "@/i18n/client";

/** Beside every order and message form of a brand we haven't verified: how not to lose money to a stranger. */
export function PayLater({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div className={`flex gap-3 rounded-xl bg-amber-50 p-3 text-[15px] text-amber-950 ${className}`} role="note" data-testid="pay-later">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 8v5M12 16.5v.01" /></svg>
      <p><strong className="font-semibold">{t.safety.payTitle}</strong> {t.safety.payBody}</p>
    </div>
  );
}
