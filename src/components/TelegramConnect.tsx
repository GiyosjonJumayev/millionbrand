"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

export function TelegramConnect({ enabled, connected }: { enabled: boolean; connected: boolean }) {
  const { t } = useI18n();
  const o = t.owner;
  const router = useRouter();
  const [opened, setOpened] = useState(false);
  async function connect() {
    // Open the tab first so pop-up blockers allow it, then point it at the bot.
    const w = window.open("", "_blank");
    const res = await fetch("/api/telegram/link", { method: "POST" });
    const j = await res.json();
    if (res.ok && w) { w.location.href = j.url; setOpened(true); } else w?.close();
  }
  async function disconnect() {
    await fetch("/api/telegram/link", { method: "DELETE" });
    router.refresh();
  }
  return (
    <section className="card flex flex-wrap items-center gap-4 p-5">
      <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#229ED9" /><path d="m5.5 11.8 11-4.3c.5-.2 1 .1.8.9l-1.9 8.8c-.1.6-.5.8-1 .5l-2.8-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-2.9 5.3-4.8c.2-.2 0-.3-.3-.1l-6.6 4.1-2.8-.9c-.6-.2-.6-.6.1-.8z" fill="#fff" /></svg>
      <div className="min-w-[12rem] flex-1">
        <h2 className="font-semibold">{o.telegram}</h2>
        <p className="text-[15px] text-muted">{!enabled ? o.telegramOff : connected ? o.telegramConnected : opened ? o.telegramOpen : o.telegramText}</p>
      </div>
      {enabled && (connected
        ? <button className="btn btn-ghost" onClick={disconnect}>{o.telegramDisconnect}</button>
        : <button className="btn btn-primary" onClick={connect}>{o.telegramConnect}</button>)}
    </section>
  );
}
