"use client";
import Link from "next/link";
import { useI18n } from "@/i18n/client";

export default function NotFound() {
  const { t, href } = useI18n();
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="font-display text-4xl font-extrabold">{t.notFound.title}</h1>
      <p className="mt-3 text-muted">{t.notFound.text}</p>
      <Link href={href("/")} className="btn btn-primary mt-6">{t.notFound.back}</Link>
    </div>
  );
}
