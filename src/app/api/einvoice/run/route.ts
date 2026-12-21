import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sha256 } from "@/lib/einvoice/keys";
import { supabaseStore } from "@/lib/einvoice/store";
import { runQueue } from "@/lib/einvoice/worker";
import { zatcaDirect } from "@/lib/einvoice/zatca";

// بيشغّل طابور الإبلاغ (cron كل دقيقة). مقفول لحد ما المتغيرات تتحط على السيرفر:
// EINVOICE_CRON_SECRET وEINVOICE_KEY_SECRET وعنوان بيئة واحدة على الأقل: EINVOICE_API_SANDBOX أو _SIMULATION أو _PRODUCTION
export async function POST(request: Request) {
  const { EINVOICE_CRON_SECRET: cron, EINVOICE_KEY_SECRET: keys, EINVOICE_API_SANDBOX: sandbox, EINVOICE_API_SIMULATION: simulation, EINVOICE_API_PRODUCTION: production } = process.env;
  if (!cron || cron.length < 32 || !keys || !(sandbox || simulation || production)) return new NextResponse(null, { status: 404 });
  const given = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(sha256(given), sha256(`Bearer ${cron}`))) return new NextResponse(null, { status: 404 });
  try {
    return NextResponse.json(await runQueue(supabaseStore(keys), { zatca: zatcaDirect({ baseUrls: { sandbox, simulation, production } }) }));
  } catch (e) {
    console.error("einvoice run failed", e instanceof Error ? e.message : "error");
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
