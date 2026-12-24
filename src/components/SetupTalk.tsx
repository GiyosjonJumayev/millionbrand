import type { SetupFile, SetupMessage } from "@/lib/setups";
import type { Dict } from "@/i18n/dict/en";
import { ago, type Locale } from "@/i18n/config";

/** What the owner and our team wrote to each other. `mine` is the side that is reading. */
export function SetupTalk({ messages, mine, owner, lang, t }: { messages: SetupMessage[]; mine: "owner" | "admin"; owner: string; lang: Locale; t: Dict }) {
  if (!messages.length) return null;
  return (
    <ul className="space-y-2" data-testid="setup-messages">
      {messages.map((m) => {
        const me = (mine === "admin") === !!m.from_admin;
        return (
          <li key={m.id} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] ${me ? "ml-auto bg-brand-50" : "bg-paper"}`}>
            <p className="text-sm text-muted">{m.from_admin ? t.setup.team : owner} · {ago(m.created_at, lang)}</p>
            <p className="whitespace-pre-line break-words">{m.body}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** Photos and PDFs the owner sent; `actions` adds an admin's buttons under a photo. */
export function SetupFiles({ files, t, actions }: { files: SetupFile[]; t: Dict; actions?: (f: SetupFile) => React.ReactNode }) {
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-3" aria-label={t.setup.files} data-testid="setup-files">
      {files.map((f) => {
        const url = `/api/setups/${f.setup_id}/files/${f.id}`;
        return (
          <li key={f.id} className="w-32">
            <a href={url} target="_blank" rel="noopener" className="block overflow-hidden rounded-xl border border-line bg-paper">
              {f.type === "application/pdf" ? <span className="grid h-24 place-items-center font-bold text-muted">PDF</span>
                /* eslint-disable-next-line @next/next/no-img-element */
                : <img src={url} alt={f.name} loading="lazy" className="h-24 w-full object-cover" />}
              <span className="block truncate px-2 py-1 text-xs text-muted">{f.name}</span>
            </a>
            {f.type !== "application/pdf" && actions?.(f)}
          </li>
        );
      })}
    </ul>
  );
}
