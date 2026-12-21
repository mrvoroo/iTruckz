import { connection } from "next/server";

// رابط واتساب الدعم وقت التشغيل (SUPPORT_WHATSAPP في Railway)، عشان صفحة البيع تفضل ثابتة وسريعة
export async function GET(request: Request) {
  await connection();
  const wa = (process.env.SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const proto = request.headers.get("x-forwarded-proto") ?? "https";
  const target = wa ? `https://wa.me/${wa}?text=${encodeURIComponent("أهلاً، عندي سؤال عن iTruckz")}` : `${proto}://${host}/`;
  return Response.redirect(target, 302);
}
