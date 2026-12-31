// The parts of Next.js the site uses, for a page with no server behind it.
import { createContext, useContext, useMemo } from "react";
import satori from "satori";
import sharp from "./sharp.js";
export const RouteContext = createContext({ pathname: "/", search: "", params: {} });
const go = (url, o) => globalThis.__site.navigate(url, o);
const client = (f) => Object.assign(f, { $$client: true });

// next/link
export default client(function Link({ href, prefetch, replace, scroll, shallow, locale, onClick, children, ...rest }) {
  const url = typeof href === "string" ? href : `${href.pathname ?? ""}${href.query ? "?" + new URLSearchParams(href.query) : ""}`;
  return <a href={url} onClick={(e) => {
    onClick?.(e);
    if (e.defaultPrevented || !url.startsWith("/")) return;
    e.preventDefault();
    go(url, { replace, scroll });
  }} {...rest}>{children}</a>;
});

// next/navigation
const router = { push: (u, o) => go(u, o), replace: (u, o) => go(u, { ...o, replace: true }), refresh: () => globalThis.__site.refresh(), prefetch() {}, back: () => globalThis.__site.back(), forward() {} };
export const useRouter = () => router;
export const usePathname = () => useContext(RouteContext).pathname;
export const useParams = () => useContext(RouteContext).params;
export const useSearchParams = () => { const { search } = useContext(RouteContext); return useMemo(() => new URLSearchParams(search), [search]); };
export class Redirect extends Error { constructor(to) { super("redirect"); this.to = to; } }
export class NotFound extends Error {}
export const redirect = (to) => { throw new Redirect(to); };
export const permanentRedirect = redirect;
export const notFound = () => { throw new NotFound("not found"); };

// next/headers
export const cookies = async () => globalThis.__site.jar;
export const headers = async () => new Headers({ host: "millionbrands.test", "user-agent": navigator.userAgent, "x-forwarded-for": "127.0.0.1", cookie: globalThis.__site.jar.header() });

// next/cache, next/server
export const revalidatePath = () => {};
export const revalidateTag = () => {};
export const unstable_cache = (f) => f;
export const after = (f) => void setTimeout(async () => { try { await (typeof f === "function" ? f() : f); } catch (e) { console.warn("after", e); } }, 0);
export const NextResponse = Response;

// next/og
export class ImageResponse extends Response {
  constructor(element, { width = 1200, height = 630, fonts, headers } = {}) {
    super(new ReadableStream({ async start(c) {
      try { c.enqueue(new Uint8Array(await sharp(Buffer.from(await satori(element, { width, height, fonts }))).png().toBuffer())); c.close(); } catch (e) { console.error(e); c.error(e); }
    } }), { headers: { ...headers, "content-type": "image/png" } });
  }
}
