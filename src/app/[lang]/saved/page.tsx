import { MyCoupons } from "@/components/MyCoupons";
import { SavedList } from "@/components/SavedList";
import { deviceId } from "@/lib/coupons";
import { followingUrl } from "@/lib/followers";
import { telegramEnabled } from "@/lib/telegram";
import { langOf } from "@/i18n/server";

export async function generateMetadata(props: PageProps<"/[lang]/saved">) {
  const { t } = await langOf(props.params);
  return { title: t.saved.title, robots: { index: false } };
}

export default async function Saved(props: PageProps<"/[lang]/saved">) {
  const { lang, t } = await langOf(props.params);
  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{t.saved.title}</h1>
      <p className="mt-2 text-muted">{t.saved.lead}</p>
      <MyCoupons device={await deviceId()} lang={lang} t={t} />
      <SavedList />
      {telegramEnabled() && <p className="mt-8 text-muted" data-testid="following">{t.follow.savedNote} <a href={followingUrl()} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-600 hover:underline">{t.follow.savedOpen}</a></p>}
    </div>
  );
}
