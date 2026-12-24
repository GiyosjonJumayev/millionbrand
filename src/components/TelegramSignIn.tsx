"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { storedRef } from "./RefCapture";

/**
 * "Continue with Telegram": opens the bot, then waits here until the person presses Start there.
 * Polls every 2 seconds for up to 10 minutes, and stops when the tab is closed.
 */
export function TelegramSignIn({ onDone, code }: { onDone: () => void; code?: () => { ref?: string; code?: string } }) {
  const { t } = useI18n();
  const g = t.tgAuth;
  const [state, setState] = useState<"idle" | "waiting" | "error">("idle");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);

  async function start() {
    setError("");
    const signup = code?.() ?? { ref: storedRef() };
    // Open the tab first, inside the click, so pop-up blockers allow it; point it at the bot when the link is ready.
    const tab = window.open("about:blank", "_blank");
    const res = await fetch("/api/auth/telegram/start", { method: "POST", body: JSON.stringify({ code: signup.code }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { tab?.close(); setState("error"); setError(j.error ?? g.failed); return; }
    setUrl(j.url);
    if (tab) tab.location.href = j.url;
    setState("waiting");
    const until = Date.now() + 10 * 60_000;
    clearInterval(timer.current);
    timer.current = setInterval(async () => {
      if (Date.now() > until) { clearInterval(timer.current); setState("error"); setError(g.expired); return; }
      const r = await fetch("/api/auth/telegram/poll", { method: "POST", body: JSON.stringify({ token: j.token, ref: signup.code || signup.ref }) }).catch(() => null);
      if (!r) return;
      if (r.ok && (await r.clone().json()).ok) { clearInterval(timer.current); onDone(); return; }
      if (!r.ok) { clearInterval(timer.current); setState("error"); setError((await r.json().catch(() => ({}))).error ?? g.failed); }
    }, 2000);
  }

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3 text-sm text-muted"><span className="h-px flex-1 bg-line" />{g.or}<span className="h-px flex-1 bg-line" /></div>
      <button type="button" onClick={start} data-testid="tg-signin"
        className="btn mt-4 w-full gap-2 bg-[#229ED9] text-white hover:bg-[#1b8cc2]">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3Z" /></svg>
        {g.button}
      </button>
      {state === "waiting" && (
        <div role="status" className="mt-3 rounded-xl bg-paper p-4 text-[15px]">
          <p className="font-semibold">{g.waiting}</p>
          <p className="mt-1 text-muted">{g.waitingText}</p>
          <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-brand-600 hover:underline">{g.openAgain}</a>
        </div>
      )}
      {state === "error" && <p role="alert" className="mt-3 text-[15px] text-red-700">{error}</p>}
    </div>
  );
}
