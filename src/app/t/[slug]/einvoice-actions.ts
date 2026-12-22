"use server";

import { refresh } from "next/cache";
import { currentMember } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { einvoiceLinkSchema, firstError } from "@/lib/validation";
import { onboardConfig } from "@/lib/einvoice/config";
import { encryptSecrets } from "@/lib/einvoice/keys";
import { OnboardError, onboard } from "@/lib/einvoice/onboard";
import type { EInvoicePayload, Environment } from "@/lib/einvoice/types";

export type LinkResult = { ok?: boolean; error?: string };

const ONBOARD = {
  otp: "الرمز غلط أو انتهى (صالح ساعة وحدة). طلّع رمز جديد من «فاتورة» وجرّب.",
  network: "ما قدرنا نوصل للهيئة الحين. جرّب بعد شوي برمز جديد.",
  compliance: "الهيئة ما قبلت بيانات العربة. راجع السجل والعنوان، ولو تكررت تواصل مع الدعم.",
  authority: "الهيئة ما أكملت الربط. جرّب مرة برمز جديد، ولو تكررت تواصل مع الدعم.",
} as const;
const DB: Record<string, string> = {
  forbidden: "المالك بس يقدر يربط العربة.",
  vat_number_missing: "احفظ الرقم الضريبي أول.",
  einvoice_already_linked: "العربة مربوطة من قبل.",
  einvoice_vat_changed: "الرقم الضريبي تغيّر أثناء الربط. جرّب برمز جديد.",
  einvoice_unfinished: "فيه فواتير ما وصلت الهيئة. تواصل مع الدعم.",
};

/** المالك يكتب الرمز مرة وحدة، والباقي كله هنا. الرمز والمفتاح ما يتسجلوش في أي log */
export async function linkEInvoice(slug: string, input: unknown): Promise<LinkResult> {
  const me = await currentMember();
  const m = me?.member;
  if (!me || !m || m.tenant.slug !== slug || m.role !== "owner") return { error: DB.forbidden };
  const config = onboardConfig();
  if (!config) return { error: "الربط قريب، ما تفعّل بعد." };
  const p = einvoiceLinkSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const v = p.data;
  const tenant = m.tenant.id;
  const db = supabaseAdmin();
  const failed = (message: string): LinkResult => {
    const known = Object.entries(DB).find(([k]) => message.includes(k))?.[1];
    if (!known) console.error("einvoice link failed", tenant, message);
    return { error: known ?? "حصلت مشكلة. جرّب مرة ثانية" };
  };

  const begin = await db.rpc("einvoice_begin", {
    p_tenant: tenant, p_actor: me.userId,
    p: { environment: config.environment, seller_id_scheme: v.idScheme, seller_id: v.sellerId, street: v.street, building_no: v.buildingNo, district: v.district, city: v.city, postal_code: v.postalCode },
  });
  if (begin.error) return failed(begin.error.message);
  const unit = begin.data as { unitId: string; environment: Environment; businessType: string; seller: EInvoicePayload["seller"] };
  try {
    const secrets = await onboard({ environment: unit.environment, baseUrl: config.baseUrl, otp: v.otp, unitId: unit.unitId, businessType: unit.businessType, seller: unit.seller });
    const finish = await db.rpc("einvoice_finish", {
      p_tenant: tenant, p_actor: me.userId, p_unit: unit.unitId, p_vat: unit.seller.vatNumber, p_sealed: encryptSecrets(secrets, tenant, unit.unitId, config.keySecret),
    });
    if (finish.error) return failed(finish.error.message);
  } catch (e) {
    if (!(e instanceof OnboardError)) return failed(e instanceof Error ? e.name : "error");
    console.error("einvoice onboard", tenant, e.message);
    return { error: ONBOARD[e.code] };
  }
  refresh();
  return { ok: true };
}
