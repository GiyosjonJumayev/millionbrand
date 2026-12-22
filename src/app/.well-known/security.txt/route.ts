// Where security researchers report a problem (RFC 9116). Uses SECURITY_EMAIL, else ADMIN_EMAIL.
export const dynamic = "force-dynamic";

export function GET() {
  const email = (process.env.SECURITY_EMAIL || process.env.ADMIN_EMAIL || "").trim();
  if (!email || email.endsWith(".test")) return new Response("Not found", { status: 404 });
  const site = (process.env.SITE_URL ?? "").replace(/\/$/, "");
  const expires = new Date(Date.now() + 180 * 86400_000).toISOString();
  const lines = [`Contact: mailto:${email}`, `Expires: ${expires}`, "Preferred-Languages: en, ru, uz"];
  if (site) lines.push(`Canonical: ${site}/.well-known/security.txt`, `Policy: ${site}/en/legal`);
  return new Response(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
