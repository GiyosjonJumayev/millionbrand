import { HttpError } from "./auth";

/**
 * Fixed-window rate limits kept in memory. Enough for one app server; with several
 * servers, move the counters to Redis (same keys).
 */
type Bucket = { n: number; reset: number };
type G = typeof globalThis & { __mbrl?: Map<string, Bucket> };
const buckets = () => ((globalThis as G).__mbrl ??= new Map());

/**
 * The client's address. CLIENT_IP_HEADER names a header your host always sets itself, such as Railway's
 * x-real-ip. Otherwise, behind a proxy, the proxy appends it to X-Forwarded-For, so read from the right.
 */
export function clientIp(req: Request): string {
  const own = process.env.CLIENT_IP_HEADER && req.headers.get(process.env.CLIENT_IP_HEADER)?.trim();
  if (own) return own;
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1);
  if (hops <= 0) return req.headers.get("x-real-ip") ?? "local";
  const xff = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - hops] ?? xff[0] ?? req.headers.get("x-real-ip") ?? "local";
}

/** Counts one hit for `key` and returns false once it passes `limit` within `windowSec`. */
export function hit(key: string, limit: number, windowSec: number): boolean {
  const now = Date.now();
  const m = buckets();
  let b = m.get(key);
  if (!b || b.reset <= now) {
    b = { n: 0, reset: now + windowSec * 1000 };
    m.set(key, b);
    if (m.size > 50_000) for (const [k, v] of m) if (v.reset <= now) m.delete(k);
  }
  b.n++;
  return b.n <= limit;
}

/** How many hits `key` has in its current window, without counting one. */
export const count = (key: string) => {
  const b = buckets().get(key);
  return b && b.reset > Date.now() ? b.n : 0;
};

export const clear = (key: string) => buckets().delete(key);

export const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";

/** Throws 429 when the client has used up this action's allowance. */
export function limit(req: Request, action: string, max: number, windowSec: number, extraKey = "") {
  if (process.env.RATE_LIMITS === "off") return;
  if (!hit(`${action}:${clientIp(req)}${extraKey ? ":" + extraKey : ""}`, max, windowSec)) throw new HttpError(429, TOO_MANY);
}

/** Honeypot: a hidden field people never see. Bots that fill every input get a generic error. */
export function botCheck(body: Record<string, unknown>) {
  if (typeof body.company_site === "string" && body.company_site.trim() !== "") throw new HttpError(400, "Something went wrong. Please try again.");
}
