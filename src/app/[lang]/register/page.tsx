import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { langOf } from "@/i18n/server";

export async function generateMetadata(props: PageProps<"/[lang]/register">) {
  const { t } = await langOf(props.params);
  return { title: t.auth.titleRegister };
}

export default function Register() {
  return <Suspense><AuthForm mode="register" /></Suspense>;
}
