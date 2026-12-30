import { getHelp } from "@/i18n/help";
import { supportContacts } from "@/lib/support";
import { fill, type Locale } from "@/i18n/config";

/** Ways to write to us. Nothing when none is set on this server. */
export function SupportBox({ lang }: { lang: Locale }) {
  const h = getHelp(lang), c = supportContacts();
  if (!c.telegram && !c.email && !c.phone) return null;
  return (
    <section className="mt-12 rounded-2xl bg-paper p-6" id="contact" data-testid="support">
      <h2 className="font-display text-xl font-bold">{h.contactTitle}</h2>
      <p className="mt-1 text-[16px] text-muted">{h.contactLead}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {c.telegram && <a href={`https://t.me/${c.telegram}`} target="_blank" rel="noopener noreferrer" className="btn btn-primary">Telegram: @{c.telegram}</a>}
        {c.email && <a href={`mailto:${c.email}`} className="btn btn-ghost">{c.email}</a>}
        {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="btn btn-ghost">{fill(h.phone, { phone: c.phone })}</a>}
      </div>
    </section>
  );
}
