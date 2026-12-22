import { Suspense } from "react";
import { connection } from "next/server";
import { HelpButton } from "./help-button";
import type { HelpTopic } from "@/lib/help";

type Props = { topic: HelpTopic; className?: string };

/** «؟» مع رقم الدعم وقت التشغيل (SUPPORT_WHATSAPP). من غير رقم زر واتساب ما يظهر */
export function Help(p: Props) {
  return <Suspense fallback={<span aria-hidden className="size-12 shrink-0" />}><WithSupport {...p} /></Suspense>;
}

async function WithSupport(p: Props) {
  await connection();
  return <HelpButton {...p} whatsapp={(process.env.SUPPORT_WHATSAPP ?? "").replace(/\D/g, "") || undefined} />;
}
