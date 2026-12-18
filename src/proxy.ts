import { NextResponse, type NextRequest } from "next/server";
import { isLocale, LANG_COOKIE, negotiate } from "./i18n/config";

// Every page lives under /uz, /ru or /en. A path without one is redirected to the
// visitor's remembered language, else their browser's, else Uzbek.
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const first = pathname.split("/")[1];
  if (isLocale(first)) {
    const res = NextResponse.next();
    // Remember the language on full page loads only. In-app requests (prefetches of
    // other links) must not change it; the language switcher sets it in the browser.
    const inApp = req.headers.has("rsc") || req.headers.has("next-router-prefetch");
    if (!inApp && req.cookies.get(LANG_COOKIE)?.value !== first)
      res.cookies.set(LANG_COOKIE, first, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    return res;
  }
  const saved = req.cookies.get(LANG_COOKIE)?.value;
  const lang = isLocale(saved) ? saved : negotiate(req.headers.get("accept-language"));
  const url = req.nextUrl.clone();
  url.pathname = `/${lang}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip API routes, Next internals and files with an extension.
  matcher: ["/((?!api|_next|.*\\.[\\w]+$).*)"],
};
