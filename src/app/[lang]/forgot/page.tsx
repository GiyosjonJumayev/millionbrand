import { ForgotForm } from "@/components/PasswordReset";
import { langOf } from "@/i18n/server";

export async function generateMetadata(props: PageProps<"/[lang]/forgot">) {
  const { t } = await langOf(props.params);
  return { title: t.auth.forgotTitle, robots: { index: false } };
}

export default function Forgot() {
  return <ForgotForm />;
}
