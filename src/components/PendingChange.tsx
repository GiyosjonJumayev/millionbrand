import type { Brand } from "@/lib/brands";
import type { Dict } from "@/i18n/dict/en";
import { fill, type Locale } from "@/i18n/config";
import { declinedChange, waitingChange, type Proposal } from "@/lib/changes";
import { isTel } from "@/lib/links";
import { WithdrawChange } from "./ChangeActions";

/** A page link or a number on a button, as label and value. */
export const linkPart = (u: string, t: Dict): [string, string] => (isTel(u) ? [t.safety.buttonNumber, u.slice(4)] : [t.safety.pageLink, u]);
const short = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");

/** Tells the owner which new name, logo or links wait for a check, or why the last ones were declined. */
export function PendingChange({ brand, t }: { brand: Brand; lang: Locale; t: Dict }) {
  const s = t.safety;
  const c = waitingChange(brand.id);
  const no = c ? undefined : declinedChange(brand.id);
  if (no) return (
    <div className="mx-auto mt-6 max-w-[1500px] px-4"><p className="rounded-xl bg-red-50 px-4 py-3 text-[15px] text-red-900" data-testid="change-declined">{fill(s.declined, { notes: no.notes })}</p></div>
  );
  if (!c) return null;
  return (
    <div className="mx-auto mt-6 max-w-[1500px] px-4">
      <section className="flex flex-wrap items-start gap-x-6 gap-y-3 rounded-xl bg-amber-50 px-4 py-3 text-amber-950" aria-labelledby="waiting-title" data-testid="change-waiting">
        <div className="min-w-0 flex-1 basis-80 text-[15px]">
          <h2 id="waiting-title" className="font-semibold">{s.waitingTitle}</h2>
          <p>{s.waitingBody}</p>
          <ul className="mt-2 space-y-1">{parts(c.data, t).map(([label, value]) => <li key={label + value} className="break-words"><span className="font-semibold">{label}</span>{value && `: ${value}`}</li>)}</ul>
        </div>
        <WithdrawChange brandId={brand.id} />
      </section>
    </div>
  );
}

/** What is new, as label and value. */
export function parts(p: Proposal, t: Dict): [string, string][] {
  const s = t.safety;
  return [
    ...(p.name ? [[s.name, p.name]] : []), ...(p.logo ? [[s.logo, ""]] : []), ...(p.website ? [[s.website, short(p.website)]] : []),
    ...(p.phone ? [[s.phone, p.phone]] : []), ...(p.whatsapp ? [["WhatsApp", `+${p.whatsapp}`]] : []),
    ...Object.entries(p.socials ?? {}).map(([k, u]) => [k[0].toUpperCase() + k.slice(1), short(u)]),
    ...(p.links ?? []).map((u) => { const [k, v] = linkPart(u, t); return [k, short(v)]; }),
  ] as [string, string][];
}
