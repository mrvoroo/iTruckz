import { notFound } from "next/navigation";
import { appManifest } from "@/lib/manifest";
import { SLUG_RE } from "@/lib/slug";

// على روابط التجربة (/t/slug) التطبيق المثبّت يفتح على العربة مش على صفحة البيع
export async function GET(_req: Request, ctx: RouteContext<"/t/[slug]/manifest.webmanifest">) {
  const { slug } = await ctx.params;
  if (!SLUG_RE.test(slug)) notFound();
  return new Response(JSON.stringify(appManifest(`/t/${slug}`)), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" },
  });
}
