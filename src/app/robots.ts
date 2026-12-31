import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.SITE_URL ?? "http://localhost:3000";
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/*/dashboard", "/*/admin", "/*/checkout", "/*/advertise", "/*/claim/", "/*/remove/", "/*/handover/", "/*/booking/", "/*/coupon/", "/*/till/"] },
    sitemap: `${base}/sitemap.xml`,
  };
}
