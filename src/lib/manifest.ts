import type { MetadataRoute } from "next";

/** بيانات تثبيت التطبيق على الشاشة الرئيسية. startUrl: رابط العربة اللي يفتح عليه */
export function appManifest(startUrl: string, name = "iTruckz"): MetadataRoute.Manifest {
  return {
    id: startUrl,
    name,
    short_name: name.length > 12 ? "iTruckz" : name,
    description: "طلبات ومطبخ وكاشير للفود ترك، ويشتغل بدون نت",
    start_url: startUrl,
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    dir: "rtl",
    lang: "ar",
    background_color: "#f8fafc",
    theme_color: "#0369a1",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
