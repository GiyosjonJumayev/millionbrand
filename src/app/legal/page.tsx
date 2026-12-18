export const metadata = { title: "Rules, terms and privacy" };

const SECTIONS = [
  { id: "rules", t: "Advertiser rules", body: [
    "You may only advertise a business you own or are authorised to represent, using a logo you have the right to use.",
    "Descriptions must be accurate. No fake reviews, impersonation, or claims you can't back up.",
    "Not allowed: illegal products or services, weapons, drugs, gambling where it is not licensed, adult content, hate, scams and get-rich-quick schemes.",
    "We review every placement before it goes live and may remove brands that break these rules later.",
  ] },
  { id: "terms", t: "Terms", body: [
    "A placement gives your brand a block of units on the wall for as long as the platform runs. Units can't be resold or transferred without our approval.",
    "Analytics show measured impressions and clicks. We don't promise traffic, leads or sales.",
    "These terms are a starting draft and must be reviewed by a lawyer in each country where Million Brands sells placements before launch.",
  ] },
  { id: "privacy", t: "Privacy", body: [
    "We store your account details, your brand profile and your orders. Payment card details are handled by the payment provider and never reach our servers.",
    "Visitor analytics are anonymous counters per brand per day. We don't build profiles of visitors.",
    "Messages sent through a brand's contact form are stored so the brand can receive them.",
  ] },
  { id: "refunds", t: "Refunds and takedowns", body: [
    "If we can't approve your placement, we refund it in full and release the space.",
    "Anyone can report a brand from its page. We review reports and may hide a brand while we investigate.",
    "Trademark owners can ask us to remove a logo used without permission.",
  ] },
];

export default function Legal() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">Rules, terms and privacy</h1>
      <nav className="mt-4 flex flex-wrap gap-3 text-[15px]">{SECTIONS.map((s) => <a key={s.id} href={`#${s.id}`} className="font-semibold text-brand-600 hover:underline">{s.t}</a>)}</nav>
      {SECTIONS.map((s) => (
        <section key={s.id} id={s.id} className="mt-10">
          <h2 className="font-display text-2xl font-bold">{s.t}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[17px]">{s.body.map((b) => <li key={b}>{b}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}
