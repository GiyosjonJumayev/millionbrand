import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { demoMode, withSamples } from "@/lib/mode";
import { href } from "@/i18n/config";
import { langOf } from "@/i18n/server";
import { telegramEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/login">) {
  const { t } = await langOf(props.params);
  return { title: t.auth.titleSignIn, robots: { index: false } };
}

export default async function Login(props: PageProps<"/[lang]/login">) {
  const { lang } = await langOf(props.params);
  const user = await currentUser();
  if (user) redirect(href(lang, user.role === "admin" ? "/admin" : "/dashboard"));
  return <Suspense><AuthForm mode="login" telegram={telegramEnabled()} demoHint={demoMode() && withSamples()} /></Suspense>;
}
