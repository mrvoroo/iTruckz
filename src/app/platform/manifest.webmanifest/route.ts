import { appManifest } from "@/lib/manifest";

// لوحة المطوّر كتطبيق على الجوال: تفتح على اللوحة مش على صفحة البيع (مفيهوش أي بيانات)
export function GET() {
  return new Response(JSON.stringify(appManifest("/platform", "لوحة iTruckz")), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" },
  });
}
