import { Suspense } from "react";
import { ResetForm } from "@/components/PasswordReset";
import { langOf } from "@/i18n/server";

export async function generateMetadata(props: PageProps<"/[lang]/reset">) {
  const { t } = await langOf(props.params);
  return { title: t.auth.resetTitle, robots: { index: false }, referrer: "no-referrer" as const };
}

export default function Reset() {
  return <Suspense><ResetForm /></Suspense>;
}
