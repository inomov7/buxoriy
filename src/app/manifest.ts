import type { MetadataRoute } from "next";

/** Telefonda "Bosh ekranga qo‘shish" — CRM alohida ilova kabi (manzil satrisiz) ochiladi. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ta'lim Markazi CRM",
    short_name: "CRM",
    description: "Lidlar, o‘quvchilar va to‘lovlar — operator va admin paneli",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#4f46e5",
    lang: "uz",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
