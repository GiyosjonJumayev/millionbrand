"use client";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

export function SignOut({ className, label }: { className: string; label: string }) {
  const router = useRouter();
  const { href } = useI18n();
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        router.push(href("/"));
        router.refresh();
      }}
    >
      {label}
    </button>
  );
}
