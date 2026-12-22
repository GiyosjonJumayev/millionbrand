import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { langOf } from "@/i18n/server";
import { telegramEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/register">) {
  const { t } = await langOf(props.params);
  return { title: t.auth.titleRegister };
}

export default function Register() {
  return <Suspense><AuthForm mode="register" telegram={telegramEnabled()} /></Suspense>;
}
