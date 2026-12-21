import type { Metadata } from "next";
import { Suspense } from "react";
import { MapView } from "@/components/MapView";
import { categoryCounts } from "@/lib/brands";
import { langOf, alternates } from "@/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/map">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  return { title: t.map.title, description: t.map.lead, alternates: alternates(lang, "/map") };
}

export default async function MapPage(props: PageProps<"/[lang]/map">) {
  const { t } = await langOf(props.params);
  const sp = await props.searchParams;
  const focus = typeof sp.brand === "string" ? sp.brand.slice(0, 80) : undefined;
  return (
    <>
      <h1 className="sr-only">{t.map.title}</h1>
      <Suspense><MapView categories={categoryCounts()} focus={focus} /></Suspense>
    </>
  );
}
