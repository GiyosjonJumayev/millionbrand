import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { langOf } from "@/i18n/server";
import { telegramEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/login">) {
  const { t } = await langOf(props.params);
  return { title: t.auth.titleSignIn, robots: { index: false } };
}

export default function Login() {
  return <Suspense><AuthForm mode="login" telegram={telegramEnabled()} demoHint={process.env.DEMO_MODE !== "false" && process.env.SEED !== "empty"} /></Suspense>;
}
