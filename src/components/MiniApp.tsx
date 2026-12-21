"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";

/**
 * Telegram passes the Mini App's signed launch data in the address (#tgWebAppData=...), so no script from
 * telegram.org is needed. Signs in with it, then opens the home page, or a brand when the link named one.
 */
export function MiniApp({ bot }: { bot: string }) {
  const { t, href } = useI18n();
  const g = t.tgAuth;
  const [state, setState] = useState<"working" | "framed" | "none" | "error">("working");
  const [error, setError] = useState("");
  const [open, setOpen] = useState("/");

  useEffect(() => {
    const data = new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData");
    if (!data) { setState("none"); return; }
    fetch("/api/auth/telegram/webapp", { method: "POST", body: JSON.stringify({ initData: data }) })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { setError(j.error ?? g.failed); setState("error"); return; }
        const to = href(j.open ?? "/");
        setOpen(to);
        // Inside Telegram Web the app is framed, and the rest of the site refuses frames: offer a new tab there.
        if (window.top !== window.self) setState("framed");
        else window.location.replace(to);
      })
      .catch(() => { setError(g.failed); setState("error"); });
  }, [g.failed, href]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 py-14 text-center">
      <span aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-2xl bg-[#229ED9] text-3xl text-white">✈</span>
      <h1 className="mt-5 font-display text-3xl font-extrabold">{g.appTitle}</h1>
      {state === "working" && <p role="status" className="mt-3 text-muted">{g.appWorking}</p>}
      {state === "framed" && (
        <>
          <p className="mt-3 text-muted">{g.appFramed}</p>
          <a href={open} target="_blank" rel="noopener" className="btn btn-primary mt-5">{g.appOpen}</a>
        </>
      )}
      {state === "none" && (
        <>
          <p className="mt-3 text-muted">{g.appNone}</p>
          {bot && <a href={`https://t.me/${bot}`} className="btn mt-5 bg-[#229ED9] text-white">{g.appBot}</a>}
          <Link href={href("/")} className="mt-3 font-semibold text-brand-600 hover:underline">{g.appSite}</Link>
        </>
      )}
      {state === "error" && (
        <>
          <p role="alert" className="mt-3 text-red-700">{error}</p>
          <Link href={href("/")} className="btn btn-ghost mt-5">{g.appSite}</Link>
        </>
      )}
    </div>
  );
}
