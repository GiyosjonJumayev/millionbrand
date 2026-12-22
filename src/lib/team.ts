import { db, audit } from "./db";
import { HttpError, needsTwoFactorSetup, type User } from "./auth";
import type { Brand } from "./brands";

// Who may manage a brand: its owner, invited team members (editors), and admins.
// Members can edit the profile, read the inbox, see stats and buy more space; only the owner manages the team.

export function isMember(userId: number, brandId: number) {
  return !!db().prepare("SELECT 1 FROM brand_members WHERE brand_id = ? AND user_id = ?").get(brandId, userId);
}

export function canManage(user: User | null, brand: Pick<Brand, "id" | "user_id"> | undefined | null) {
  if (!user || !brand) return false;
  return (user.role === "admin" && !needsTwoFactorSetup(user)) || brand.user_id === user.id || isMember(user.id, brand.id);
}

export function managedBrands(userId: number) {
  return db()
    .prepare(
      `SELECT b.*, CASE WHEN b.user_id = ? THEN 'owner' ELSE 'editor' END my_role FROM brands b
       WHERE b.user_id = ? OR b.id IN (SELECT brand_id FROM brand_members WHERE user_id = ?) ORDER BY b.id DESC`
    )
    .all(userId, userId, userId) as (Brand & { my_role: "owner" | "editor" })[];
}

/** Turns invites sent to this email into team memberships. Called after sign-in and registration. */
export function claimInvites(userId: number, email: string) {
  const d = db();
  const invites = d.prepare("SELECT id, brand_id FROM brand_invites WHERE email = ?").all(email.toLowerCase()) as { id: number; brand_id: number }[];
  for (const i of invites) {
    d.prepare("INSERT OR IGNORE INTO brand_members (brand_id, user_id) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM brands WHERE id = ? AND user_id = ?)").run(i.brand_id, userId, i.brand_id, userId);
    d.prepare("DELETE FROM brand_invites WHERE id = ?").run(i.id);
    audit(userId, "join_team", "brand", i.brand_id);
  }
}

export function team(brandId: number) {
  const d = db();
  const owner = d.prepare("SELECT u.id, u.name, u.email FROM users u JOIN brands b ON b.user_id = u.id WHERE b.id = ?").get(brandId) as { id: number; name: string; email: string };
  const members = d.prepare("SELECT u.id, u.name, u.email FROM brand_members m JOIN users u ON u.id = m.user_id WHERE m.brand_id = ? ORDER BY m.created_at").all(brandId) as { id: number; name: string; email: string }[];
  const invites = d.prepare("SELECT id, email FROM brand_invites WHERE brand_id = ? ORDER BY id").all(brandId) as { id: number; email: string }[];
  return { owner, members, invites };
}

export function invite(actor: User, brand: Pick<Brand, "id" | "user_id">, emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Please enter a valid email address.");
  const d = db();
  const n = (d.prepare("SELECT COUNT(*) n FROM brand_members WHERE brand_id = ?").get(brand.id) as { n: number }).n
    + (d.prepare("SELECT COUNT(*) n FROM brand_invites WHERE brand_id = ?").get(brand.id) as { n: number }).n;
  if (n >= 10) throw new HttpError(400, "A brand can have up to 10 team members.");
  const u = d.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: number } | undefined;
  if (u?.id === brand.user_id) throw new HttpError(400, "That person already manages this brand.");
  if (u) {
    if (isMember(u.id, brand.id)) throw new HttpError(400, "That person already manages this brand.");
    d.prepare("INSERT INTO brand_members (brand_id, user_id) VALUES (?,?)").run(brand.id, u.id);
  } else {
    d.prepare("INSERT OR IGNORE INTO brand_invites (brand_id, email, invited_by) VALUES (?,?,?)").run(brand.id, email, actor.id);
  }
  audit(actor.id, "invite", "brand", brand.id);
  return { added: !!u };
}
