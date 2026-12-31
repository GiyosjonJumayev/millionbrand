import type { NextConfig } from "next";

// Locks for every page and API response. Scripts and styles come from this site only (Next
// inlines small bootstraps, hence 'unsafe-inline'); nothing may frame the site; the browser
// must not guess file types. HSTS is sent only in production, where the site runs on HTTPS, and
// without includeSubDomains: on an owner's own web address (lib/hosts.ts) it would bind their other sites too.
// Map tiles: OpenStreetMap unless NEXT_PUBLIC_MAP_TILE_URL names another tile server (for example a paid one for heavy traffic).
const MAP_TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ORIGIN = new URL(MAP_TILE_URL.replace(/\{[a-z]\}/g, "a")).origin;
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${TILE_ORIGIN}`,
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src https://www.youtube-nocookie.com", // videos on brand pages, loaded only when a visitor presses play
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");
const PERMISSIONS = "camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()";
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: PERMISSIONS },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ...(process.env.NODE_ENV === "production" && process.env.HSTS !== "off"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // These run on the server only: native modules, and the PDF and font libraries, which read their own files.
  serverExternalPackages: ["better-sqlite3", "sharp", "pdfkit", "fontkit"],
  // The service worker must never be cached, so a new version reaches people at once.
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // The Telegram Mini App page may be framed by Telegram Web (web.telegram.org); nothing else may.
      // A CSP frame-ancestors list takes precedence over X-Frame-Options in current browsers.
      {
        source: "/:lang(uz|ru|en|kk|tr)/tg",
        headers: [{ key: "Content-Security-Policy", value: CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self' https://web.telegram.org https://webk.telegram.org https://webz.telegram.org") }],
      },
      // The shop's coupon scanner is the one page that may use the camera.
      {
        source: "/:lang(uz|ru|en|kk|tr)/till/:key*",
        headers: [{ key: "Permissions-Policy", value: PERMISSIONS.replace("camera=()", "camera=(self)") }],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
