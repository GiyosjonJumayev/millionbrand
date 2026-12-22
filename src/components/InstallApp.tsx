"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * Registers the service worker (public/sw.js) and offers "Install the app" where the
 * browser allows it. On iPhone and iPad, which have no install prompt, it shows how to
 * add the site to the home screen instead. Hidden once the app is installed.
 */
export function InstallApp() {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    if (standalone) return;
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as PromptEvent); };
    const onInstalled = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (!prompt && !ios) return null;
  return (
    <div className="mt-4">
      <button type="button" className="btn border border-white/20 text-white hover:bg-white/10"
        onClick={async () => {
          if (prompt) { await prompt.prompt(); await prompt.userChoice; setPrompt(null); }
          else setHint((v) => !v);
        }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14" /></svg>
        {t.pwa.install}
      </button>
      {hint && <p role="status" className="mt-2 max-w-xs text-sm text-white/70">{t.pwa.iosHint}</p>}
    </div>
  );
}
