import { ImageResponse } from "next/og";

/** Ilova ikonkasi (telefon bosh ekrani / PWA): /icons/icon-192.png, /icons/icon-512.png, /icons/apple-180.png */
const SIZES: Record<string, number> = { "icon-192.png": 192, "icon-512.png": 512, "apple-180.png": 180, "maskable-512.png": 512 };

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const size = SIZES[name];
  if (!size) return new Response(null, { status: 404 });
  const pad = name.startsWith("maskable") ? size * 0.2 : 0;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #4f46e5 0%, #2563eb 100%)",
          borderRadius: name.startsWith("maskable") || name.startsWith("apple") ? 0 : size * 0.22,
          padding: pad,
        }}
      >
        <div style={{ display: "flex", color: "white", fontSize: (size - pad * 2) * 0.42, fontWeight: 800, letterSpacing: -2 }}>CRM</div>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=604800, immutable" } }
  );
}
