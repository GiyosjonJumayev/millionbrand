"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";
import { storedRef } from "./RefCapture";

/** The code of the sales agent or business that brought someone, for a sign-up form. A link fills it in. */
export function useSignupCode() {
  const [code, setCode] = useState("");
  const [fromLink, setFromLink] = useState("");
  useEffect(() => { const r = storedRef()?.toUpperCase(); if (r) { setCode(r); setFromLink(r); } }, []);
  return {
    code, setCode,
    /** What to send: a code from a link may have run out and is not worth an error; a typed one must be right. */
    fields: (): { ref?: string; code?: string } => (code.trim() === fromLink ? { ref: fromLink || undefined } : { code: code.trim() }),
  };
}

export function SignupCodeField({ id, code, setCode }: { id: string; code: string; setCode: (s: string) => void }) {
  const { t } = useI18n();
  return (
    <div>
      <label className="label" htmlFor={id}>{t.agents.signupCode}</label>
      <input id={id} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby={`${id}-hint`} className="input" />
      <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{t.agents.signupCodeHint}</p>
    </div>
  );
}
