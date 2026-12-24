import Link from "next/link";
import type { Dict } from "@/i18n/dict/en";
import { ago, fill, href, type Locale } from "@/i18n/config";
import { logoUrl } from "@/lib/brands";
import { waitingChanges, withChange } from "@/lib/changes";
import { screenBrand } from "@/lib/screening";
import { linkPart } from "./PendingChange";
import { ChangeDecision } from "./ChangeActions";

/** For admins: new names, logos and links on pages that are already public, old beside new. */
export async function ChangeQueue({ lang, t }: { lang: Locale; t: Dict }) {
  const s = t.safety;
  const flagText = t.trust.flags as Record<string, string>;
  const list = await Promise.all(waitingChanges().map(async (c) => ({
    ...c,
    // A verified brand that changes its name is checked again like any other.
    flags: await screenBrand({ ...withChange(c.brand, c), verified: c.data.name ? 0 : c.brand.verified }),
  })));
  return (
    <section className="mt-12" data-testid="change-queue">
      <h2 className="font-display text-2xl font-bold">{s.queue}</h2>
      <p className="text-[15px] text-muted">{s.queueLead}</p>
      {list.length === 0 && <p className="mt-4 rounded-xl bg-paper p-5">{s.queueEmpty}</p>}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {list.map((c) => {
          const b = c.brand, p = c.data;
          const was = JSON.parse(b.socials || "{}") as Record<string, string>;
          const rows: [string, string, string][] = [
            ...(p.name ? [[s.name, b.name, p.name] as [string, string, string]] : []),
            ...(p.website ? [[s.website, b.website, p.website] as [string, string, string]] : []),
            ...(p.phone ? [[s.phone, b.phone, p.phone] as [string, string, string]] : []),
            ...(p.whatsapp ? [["WhatsApp", b.whatsapp ? `+${b.whatsapp}` : "", `+${p.whatsapp}`] as [string, string, string]] : []),
            ...Object.entries(p.socials ?? {}).map(([k, u]) => [k[0].toUpperCase() + k.slice(1), was[k] ?? "", u] as [string, string, string]),
            ...(p.links ?? []).map((u) => { const [k, v] = linkPart(u, t); return [k, "", v] as [string, string, string]; }),
          ];
          return (
            <article key={c.id} className="card min-w-0 p-5" data-change={b.id}>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full bg-paper px-2 py-0.5 text-muted">{fill(t.trust.waitingFor, { time: ago(c.created_at, lang) })}</span>
                {!!b.verified && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-700">{t.admin.verified}</span>}
                {c.flags.map((f) => <span key={f.kind} data-flag={f.kind} className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{flagText[f.kind]}{f.detail ? `: ${f.detail}` : ""}</span>)}
              </div>
              <h3 className="font-display text-xl font-bold"><Link href={href(lang, `/b/${b.slug}`)} className="hover:underline">{b.name}</Link></h3>
              <p className="text-sm text-muted">{fill(s.changedBy, { email: c.who })}</p>
              {p.logo && (
                <div className="mt-4 flex items-center gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <figure><img src={logoUrl(b)} alt="" className="h-24 w-24 rounded-xl border border-line object-contain" /><figcaption className="mt-1 text-center text-sm text-muted">{s.now}</figcaption></figure>
                  <span aria-hidden="true" className="text-2xl text-muted">→</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <figure><img src={`/api/brands/${b.id}/logo?v=${c.id}-${c.version}`} alt="" className="h-24 w-24 rounded-xl border border-line object-contain" /><figcaption className="mt-1 text-center text-sm font-semibold">{s.next}</figcaption></figure>
                </div>
              )}
              {rows.length > 0 && (
                <dl className="mt-4 space-y-3 text-[15px]">
                  {rows.map(([label, old, next]) => (
                    <div key={label + next}>
                      <dt className="text-sm text-muted">{label}</dt>
                      {old && <dd className="break-all text-muted"><span className="sr-only">{s.now}: </span><s>{old}</s></dd>}
                      <dd className="break-all font-semibold">{/^https?:/.test(next) ? <a href={next} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-600 hover:underline">{next}</a> : next}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <ChangeDecision id={c.id} version={c.version} />
            </article>
          );
        })}
      </div>
    </section>
  );
}
