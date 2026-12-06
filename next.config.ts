import type { NextConfig } from "next";

/**
 * Xavfsizlik sarlavhalari: boshqa saytga iframe bilan joylab bo‘lmaydi (clickjacking),
 * brauzer fayl turini taxmin qilmaydi, HTTPS majburiy, kamera/mikrofon faqat o‘z saytimizda.
 */
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Docker obrazi uchun: faqat ishlash uchun kerakli fayllar (.next/standalone). Lokal `next start` o‘zgarmaydi.
  ...(process.env.NEXT_OUTPUT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
