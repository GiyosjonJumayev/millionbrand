import { NextResponse, type NextRequest } from "next/server";
import { isLocale, LANG_COOKIE, LOCALES, negotiate, type Locale } from "./i18n/config";
import { ownAddress, type OwnAddress } from "./lib/hosts";
import { PROOF_PATH } from "./lib/proof";

const FILES = ["/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/sw.js", "/favicon.ico"];

function remember(req: NextRequest, res: NextResponse, lang: Locale) {
  // Remember the language on full page loads only. In-app requests (prefetches of
  // other links) must not change it; the language switcher sets it in the browser.
  const inApp = req.headers.has("rsc") || req.headers.has("next-router-prefetch");
  if (!inApp && req.cookies.get(LANG_COOKIE)?.value !== lang)
    res.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return res;
}

const preferred = (req: NextRequest) => {
  const saved = req.cookies.get(LANG_COOKIE)?.value;
  return isLocale(saved) ? saved : negotiate(req.headers.get("accept-language"));
};

/** A page on its owner's own web address: "/" and one path for each language. Everything else is on the main site. */
function ownPage(req: NextRequest, own: OwnAddress) {
  const { pathname, search } = req.nextUrl;
  const text = (body: string, type = "text/plain") => new NextResponse(body, { headers: { "content-type": `${type}; charset=utf-8` } });
  const main = (path: string) => NextResponse.redirect(`${process.env.SITE_URL ?? "http://localhost:3000"}${path}`, 302);
  const [, first, ...rest] = pathname.split("/");
  const lang = isLocale(first) ? first : preferred(req);
  if (!own.show) return main(`/${lang}/b/${own.slug}`);
  if (pathname === PROOF_PATH) return text(own.token);
  if (pathname === "/robots.txt") return text(`User-Agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://${own.host}/sitemap.xml\n`);
  if (pathname === "/sitemap.xml")
    return text(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${LOCALES.map((l) => `<url><loc>https://${own.host}/${l}</loc></url>`).join("")}</urlset>`, "application/xml");
  if (FILES.includes(pathname)) return new NextResponse(null, { status: 404 });
  if (pathname === "/" || (isLocale(first) && !rest.join(""))) {
    const url = req.nextUrl.clone();
    url.pathname = `/site/${lang}/${own.slug}`;
    return remember(req, NextResponse.rewrite(url), lang);
  }
  return main((isLocale(first) ? pathname : `/${lang}${pathname}`) + search);
}

// Every page lives under /uz, /ru or /en. A path without one is redirected to the
// visitor's remembered language, else their browser's, else Uzbek.
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const own = ownAddress(req.headers.get("host"));
  if (own) return ownPage(req, own);
  if (FILES.includes(pathname)) return NextResponse.next();
  const first = pathname.split("/")[1];
  if (isLocale(first)) return remember(req, NextResponse.next(), first);
  const url = req.nextUrl.clone();
  url.pathname = `/${preferred(req)}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip API routes, Next internals and files with an extension, except the few files that differ on an own address.
  // API routes check the address themselves (handle in lib/auth.ts): going through here would cut large uploads short.
  matcher: ["/((?!api|_next|.*\\.[\\w]+$).*)", "/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/sw.js", "/favicon.ico"],
};
