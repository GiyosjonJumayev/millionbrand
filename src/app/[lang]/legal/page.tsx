import { langOf, alternates } from "@/i18n/server";

export async function generateMetadata(props: PageProps<"/[lang]/legal">) {
  const { lang, t } = await langOf(props.params);
  return { title: t.legal.title, alternates: alternates(lang, "/legal") };
}

export default async function Legal(props: PageProps<"/[lang]/legal">) {
  const { t } = await langOf(props.params);
  const sections = t.legal.sections;
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{t.legal.title}</h1>
      <nav className="mt-4 flex flex-wrap gap-3 text-[15px]">{sections.map((s) => <a key={s.id} href={`#${s.id}`} className="font-semibold text-brand-600 hover:underline">{s.t}</a>)}</nav>
      {sections.map((s) => (
        <section key={s.id} id={s.id} className="mt-10">
          <h2 className="font-display text-2xl font-bold">{s.t}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[17px]">{s.body.map((b) => <li key={b}>{b}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}
