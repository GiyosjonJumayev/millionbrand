import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { brandBySlug, itemsFor, logoUrl, placementsFor, track } from "@/lib/brands";
import { currentUser } from "@/lib/auth";
import { categoryName } from "@/lib/config";
import { Verified } from "@/components/Verified";
import { BrandActions } from "@/components/BrandActions";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/b/[slug]">): Promise<Metadata> {
  const b = brandBySlug((await props.params).slug);
  if (!b) return {};
  return { title: b.name, description: b.tagline || b.description.slice(0, 150), openGraph: { title: b.name, description: b.tagline, images: [logoUrl(b)] } };
}

const SOCIAL_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", telegram: "Telegram", linkedin: "LinkedIn", youtube: "YouTube", x: "X" };

export default async function BrandPage(props: PageProps<"/b/[slug]">) {
  const b = brandBySlug((await props.params).slug);
  const user = await currentUser();
  const canSeeDraft = b && user && (user.id === b.user_id || user.role === "admin");
  if (!b || (b.status !== "live" && !canSeeDraft)) notFound();
  if (b.status === "live") track([b.id], "profile_view");

  const items = itemsFor(b.id);
  const spots = placementsFor(b.id).filter((p) => p.status === "live");
  const socials = Object.entries(JSON.parse(b.socials || "{}") as Record<string, string>);
  const owned = user && user.id === b.user_id;

  return (
    <>
      {b.status !== "live" && (
        <div className="bg-sun/30 py-3 text-center text-[15px]">This is a preview. Your page goes public once your placement is approved.</div>
      )}
      <section style={{ background: b.color }} className="relative">
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 to-black/45" />
        <div className="wrap relative flex flex-wrap items-end gap-6 pb-8 pt-14 text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl(b)} alt={`${b.name} logo`} width={144} height={144} className="h-28 w-28 rounded-2xl bg-white object-contain shadow-xl ring-4 ring-white sm:h-36 sm:w-36" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-[clamp(32px,5vw,52px)] font-extrabold leading-[1.05]">{b.name}</h1>
              {b.verified ? <span className="rounded-full bg-white p-1"><Verified size={22} /></span> : null}
            </div>
            <p className="mt-2 text-lg text-white/90">{b.tagline}</p>
            <p className="mt-1 text-[15px] text-white/75">
              <Link href={`/brands?category=${b.category}`} className="underline-offset-2 hover:underline">{categoryName(b.category)}</Link>
              {b.city || b.country ? ` · ${[b.city, b.country].filter(Boolean).join(", ")}` : ""}
              {b.verified ? " · Verified business" : ""}
            </p>
          </div>
          {owned && <Link href={`/dashboard/brand/${b.id}`} className="btn bg-white text-ink">Edit page</Link>}
        </div>
      </section>

      <div className="wrap grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-bold">About {b.name}</h2>
          <p className="mt-3 whitespace-pre-line text-[17px] leading-relaxed text-ink/85">{b.description || b.tagline}</p>

          {items.length > 0 && (
            <>
              <h2 className="mt-10 font-display text-2xl font-bold">Products and services</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {items.map((i) => (
                  <li key={i.id} className="card p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-semibold">{i.name}</h3>
                      {i.price_text && <span className="text-sm font-semibold text-brand-700">{i.price_text}</span>}
                    </div>
                    <p className="mt-1 text-[15px] text-muted">{i.description}</p>
                    <span className="mt-2 inline-block rounded-full bg-paper px-2 py-0.5 text-xs text-muted">{i.kind === "service" ? "Service" : "Product"}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {spots.length > 0 && (
            <p className="mt-10 text-[15px] text-muted">
              On the wall: {spots.map((p) => `${p.w} × ${p.h} units at (${p.x}, ${p.y})`).join("; ")}.{" "}
              <Link href="/" className="font-semibold text-brand-600 hover:underline">See the wall</Link>
            </p>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card p-5">
            <BrandActions brandId={b.id} name={b.name} website={b.website} email={b.email} phone={b.phone} />
            <dl className="mt-5 space-y-3 text-[15px]">
              {b.website && <div><dt className="text-muted">Website</dt><dd className="truncate">{b.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</dd></div>}
              {b.email && <div><dt className="text-muted">Email</dt><dd className="break-all">{b.email}</dd></div>}
              {b.phone && <div><dt className="text-muted">Phone</dt><dd>{b.phone}</dd></div>}
              {b.address && <div><dt className="text-muted">Address or service area</dt><dd>{b.address}</dd></div>}
            </dl>
            {socials.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {socials.map(([k, url]) => (
                  <a key={k} href={url} target="_blank" rel="noopener noreferrer nofollow" className="rounded-full border border-line px-3 py-1.5 text-sm font-medium hover:border-brand-200 hover:bg-brand-50">{SOCIAL_LABEL[k] ?? k}</a>
                ))}
              </div>
            )}
          </div>
          {b.is_sample ? <p className="text-sm text-muted">This is a fictional sample brand used to demonstrate the platform.</p> : null}
        </aside>
      </div>
    </>
  );
}
