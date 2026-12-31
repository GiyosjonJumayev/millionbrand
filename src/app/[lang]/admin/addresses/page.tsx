import Link from "next/link";
import { AdminButton, AdminForm } from "@/components/AdminGrowth";
import { AdminNav } from "@/components/AdminNav";
import { addressPlaces, allAddresses, recordName, showHost, usedPlaces, type AdminAddress } from "@/lib/domains";
import { famousLike, siteWords } from "@/lib/lookalike";
import { langOf } from "@/i18n/server";
import { fill, href } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/addresses">) {
  const { t } = await langOf(props.params);
  return { title: t.address.admin, robots: { index: false } };
}

export default async function Addresses(props: PageProps<"/[lang]/admin/addresses">) {
  const { lang, t } = await adminPage(props.params);
  const g = t.address, all = allAddresses(), places = addressPlaces();
  const waiting = all.filter((a) => a.status === "waiting"), leaving = all.filter((a) => a.status === "removing"), on = all.filter((a) => a.status === "records" || a.status === "live");
  const head = (a: AdminAddress) => (
    <div className="min-w-0 break-words">
      <p className="text-lg font-bold">{showHost(a.host)}{showHost(a.host) !== a.host && <span className="ml-2 font-mono text-sm font-normal text-muted">{a.host}</span>}</p>
      {a.brand && <p className="text-[15px] text-muted"><Link href={href(lang, `/b/${a.slug}`)} className="font-semibold text-brand-600 hover:underline">{a.brand}</Link> · {a.email}</p>}
    </div>
  );
  const recordsForm = (a: AdminAddress) => (
    <AdminForm key={`${a.cname}${a.txt_name}${a.txt_value}`} url={`/api/admin/addresses/${a.id}`} extra={{ action: "records" }} submit={g.send} className="mt-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label" htmlFor={`cn-${a.id}`}>{g.cname}</label><input id={`cn-${a.id}`} name="cname" required defaultValue={a.cname} placeholder="abc123.up.railway.app" className="input" /></div>
        <div><label className="label" htmlFor={`tn-${a.id}`}>{g.txtName}</label><input id={`tn-${a.id}`} name="txt_name" defaultValue={a.txt_name && recordName(a.txt_name, a.host)} className="input" /></div>
        <div><label className="label" htmlFor={`tv-${a.id}`}>{g.txtValue}</label><input id={`tv-${a.id}`} name="txt_value" defaultValue={a.txt_value} className="input" /></div>
      </div>
    </AdminForm>
  );
  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="addresses" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{g.admin}</h1>
      <p className="mt-2 max-w-3xl text-muted">{g.adminLead}</p>

      <section className="mt-8">
        <h2 className="font-display text-2xl font-bold">{g.toConnect}</h2>
        {waiting.length === 0 ? <p className="mt-3 rounded-2xl bg-paper p-6 text-muted">{g.none}</p> : (
          <ul className="mt-2 divide-y divide-line border-y border-line" data-testid="addresses-waiting">
            {waiting.map((a) => {
              const like = famousLike(siteWords(`https://${showHost(a.host)}`));
              return (
                <li key={a.id} className="py-6" data-host={a.host}>
                  {head(a)}
                  {like.length > 0 && <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-amber-950" data-testid="address-famous">{fill(g.famous, { names: like.join(", ") })}</p>}
                  <ol className="mt-3 list-decimal space-y-1 pl-5 text-[15px]">{g.steps.map((s) => <li key={s}>{fill(s, { host: a.host })}</li>)}</ol>
                  {recordsForm(a)}
                  <AdminForm url={`/api/admin/addresses/${a.id}`} extra={{ action: "decline" }} submit={g.decline} className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4 [&_.btn-primary]:border [&_.btn-primary]:border-line [&_.btn-primary]:bg-white [&_.btn-primary]:text-red-700">
                    <div className="min-w-0 flex-1 basis-64"><label className="label" htmlFor={`no-${a.id}`}>{g.note}</label><input id={`no-${a.id}`} name="note" required maxLength={500} className="input" /></div>
                  </AdminForm>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {leaving.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">{g.toRemove}</h2>
          <p className="mt-1 max-w-3xl text-[15px] text-muted">{g.toRemoveText}</p>
          <ul className="mt-2 divide-y divide-line border-y border-line" data-testid="addresses-leaving">
            {leaving.map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-4" data-host={a.host}>{head(a)}<AdminButton url={`/api/admin/addresses/${a.id}`} body={{ action: "gone" }} label={g.removed} /></li>)}
          </ul>
        </section>
      )}

      {on.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">{g.connected}</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line" data-testid="addresses-on">
            {on.map((a) => (
              <li key={a.id} className="py-4" data-host={a.host}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  {head(a)}
                  <div className="text-[15px] sm:text-right">
                    <p className={`font-semibold ${a.down_since ? "text-red-700" : a.status === "live" ? "text-emerald-700" : ""}`}>{a.down_since ? fill(g.states.down, { date: a.down_since.slice(0, 10) }) : g.states[a.status as "records" | "live"]}</p>
                    {a.until && <p className="text-muted">{fill(g.until, { date: a.until.slice(0, 10) })}</p>}
                  </div>
                </div>
                {a.status === "records" && <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand-600">{g.edit}</summary>{recordsForm(a)}</details>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10 max-w-3xl">
        <AdminForm key={places} url="/api/admin/addresses" submit={g.save} className="card flex flex-wrap items-end gap-3 p-5">
          <div className="min-w-0 flex-1 basis-64"><label className="label" htmlFor="ad-places">{g.places}</label><input id="ad-places" name="places" type="number" min={0} max={1000} required defaultValue={places} className="input max-w-40" /></div>
          <p className="basis-full text-[15px] text-muted">{g.placesHint} {fill(g.placesUsed, { used: usedPlaces(), n: places })}.</p>
        </AdminForm>
      </section>
    </div>
  );
}
