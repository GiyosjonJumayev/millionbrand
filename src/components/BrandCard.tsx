import Link from "next/link";
import { localize, logoUrl, type Brand } from "@/lib/brands";
import { href, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";
import { Verified } from "./Verified";

export function BrandCard({ b, lang, t }: { b: Brand; lang: Locale; t: Dict }) {
  const { tagline } = localize(b, lang);
  return (
    <Link href={href(lang, `/b/${b.slug}`)} className="card group flex gap-4 p-4 transition hover:border-brand-200 hover:shadow-md">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoUrl(b)} alt="" width={64} height={64} loading="lazy" className="h-16 w-16 shrink-0 rounded-xl border border-line object-contain" />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-semibold group-hover:text-brand-700">
          <span className="truncate">{b.name}</span>
          {b.verified ? <Verified label={t.brand.verified} /> : null}
        </div>
        <div className="text-sm text-muted">{(t.categories as Record<string, string>)[b.category] ?? b.category}{b.city ? ` · ${b.city}` : ""}</div>
        <p className="mt-1 line-clamp-2 text-[15px] text-ink/80">{tagline}</p>
      </div>
    </Link>
  );
}
