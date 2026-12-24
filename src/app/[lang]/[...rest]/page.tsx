import { notFound } from "next/navigation";
import { langOf } from "@/i18n/server";

export async function generateMetadata(props: PageProps<"/[lang]/[...rest]">) {
  const { t } = await langOf(props.params);
  return { title: t.notFound.title };
}

// Any path that matches no page shows the translated 404.
export default function CatchAll() {
  notFound();
}
