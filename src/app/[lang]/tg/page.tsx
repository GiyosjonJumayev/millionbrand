import { MiniApp } from "@/components/MiniApp";
import { langOf } from "@/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/tg">) {
  const { t } = await langOf(props.params);
  return { title: t.tgAuth.appTitle, robots: { index: false } };
}

/** Where the Telegram Mini App opens. Signs in with Telegram's launch data, then shows the site. */
export default async function TelegramApp(props: PageProps<"/[lang]/tg">) {
  await langOf(props.params);
  return <MiniApp bot={process.env.TELEGRAM_BOT_NAME ?? ""} />;
}
