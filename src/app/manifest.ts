import type { MetadataRoute } from "next";

// Makes Million Brands installable from the browser ("Add to Home Screen").
// start_url "/" sends people to their remembered language.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Million Brands",
    short_name: "Million Brands",
    description: "A wall of up to one million brands. Discover, connect, grow.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#ffffff",
    theme_color: "#0d1d5c",
    categories: ["business", "shopping", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Brand directory", url: "/brands" },
      { name: "Get your spot", url: "/advertise" },
      { name: "Dashboard", url: "/dashboard" },
    ],
  };
}
