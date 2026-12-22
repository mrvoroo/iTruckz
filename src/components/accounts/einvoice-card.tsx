import { CheckCircle2, CircleAlert, Clock, Link2Off } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { onboardConfig } from "@/lib/einvoice/config";
import { EInvoiceLinkForm } from "@/components/accounts/einvoice-link-form";
import { einvoiceMessage, type EInvoiceMessage, type EInvoiceStatus } from "@/lib/einvoice/status";

const LOOK = {
  good: { icon: CheckCircle2, box: "bg-good-bg text-good" },
  wait: { icon: Clock, box: "bg-sky-100 text-sky-800" },
  warn: { icon: CircleAlert, box: "bg-warn-bg text-warn" },
  bad: { icon: CircleAlert, box: "bg-bad-bg text-bad" },
  off: { icon: Link2Off, box: "bg-sky-50 text-ink-2" },
} as const;

/** حالة فواتير العربة عند الهيئة، للمالك، وتحتها الربط لو لسه ما اتربطتش. بيتركّب للعربة المسجلة ضريبياً بس */
export async function EInvoiceCard({ tenantId, slug, city }: { tenantId: string; slug: string; city: string }) {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("einvoice_status", { p_tenant: tenantId });
  const status = error ? null : (data as EInvoiceStatus);
  const server = onboardConfig();
  // مش مربوطة، أو مربوطة تجربة والسيرفر اتنقل لبيئة تانية
  const config = status && server && (!status.linked || (status.environment !== "production" && status.environment !== server.environment)) ? server : null;
  return (
    <>
      <EInvoiceStatusCard message={einvoiceMessage(status)} />
      {config ? <EInvoiceLinkForm slug={slug} city={city} sandbox={config.environment !== "production"} /> : null}
    </>
  );
}

export function EInvoiceStatusCard({ message: m }: { message: EInvoiceMessage }) {
  const { icon: Icon, box } = LOOK[m.tone];
  return (
    <section aria-label="حالة الربط مع هيئة الزكاة" className="flex items-start gap-4 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
      <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${box}`}><Icon className="size-6" aria-hidden /></span>
      <div className="grid min-w-0 gap-1">
        <h2 className="font-display text-lg font-bold">{m.title}</h2>
        <p className="text-sm text-ink-2">{m.detail}</p>
        {m.sandbox ? <p className="mt-1 w-fit rounded-full bg-warn-bg px-3 py-1 text-xs font-bold text-warn">بيئة تجربة، مو فواتير رسمية</p> : null}
      </div>
    </section>
  );
}
