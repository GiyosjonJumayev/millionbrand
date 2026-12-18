"use client";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

export function SignOut() {
  const router = useRouter();
  const { t, href } = useI18n();
  return (
    <button
      className="btn hidden text-muted hover:text-ink lg:inline-flex"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        router.push(href("/"));
        router.refresh();
      }}
    >
      {t.nav.signOut}
    </button>
  );
}
