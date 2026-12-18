"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

type Person = { id: number; name: string; email: string };

export function TeamManager({ brandId, owner, members, invites, canEdit }: { brandId: number; owner: Person; members: Person[]; invites: { id: number; email: string }[]; canEdit: boolean }) {
  const { t } = useI18n();
  const o = t.owner;
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function call(method: "POST" | "DELETE", body: object) {
    setBusy(true); setMsg(null);
    const res = await fetch(`/api/brands/${brandId}/team`, { method, body: JSON.stringify(body) });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: j.error });
    if (method === "POST") { setEmail(""); setMsg({ ok: true, text: j.added ? o.added : o.invitedMsg }); }
    router.refresh();
  }

  const row = (key: string, name: string, sub: string, role: string, onRemove?: () => void) => (
    <li key={key} className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1"><p className="font-semibold">{name}</p><p className="truncate text-sm text-muted">{sub}</p></div>
      <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold">{role}</span>
      {onRemove && canEdit && <button className="btn btn-ghost !min-h-9 text-sm" disabled={busy} onClick={onRemove}>{o.remove}</button>}
    </li>
  );

  return (
    <div className="card mt-6 p-5">
      <ul className="divide-y divide-line">
        {row(`o${owner.id}`, owner.name, owner.email, o.owner)}
        {members.map((m) => row(`m${m.id}`, m.name, m.email, o.editor, () => call("DELETE", { userId: m.id })))}
        {invites.map((i) => row(`i${i.id}`, i.email, o.invited, o.editor, () => call("DELETE", { inviteId: i.id })))}
      </ul>
      {canEdit ? (
        <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); call("POST", { email }); }}>
          <div className="min-w-60 flex-1">
            <label htmlFor="invite-email" className="label">{o.inviteLabel}</label>
            <input id="invite-email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button className="btn btn-primary" disabled={busy}>{busy ? o.inviting : o.invite}</button>
        </form>
      ) : <p className="mt-4 text-sm text-muted">{o.onlyOwner}</p>}
      {msg && <p role="status" className={`mt-3 text-[15px] ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
