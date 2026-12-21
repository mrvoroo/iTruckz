import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Truck } from "lucide-react";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseConfigured } from "@/lib/env";
import { SLUG_RE } from "@/lib/slug";
import { PAYMENT_LABEL, money, riyadhTime } from "@/components/orders/labels";

export const metadata: Metadata = { title: "الإيصال", robots: { index: false, follow: false } };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// إيصال العميل (من غير دخول): الرابط فيه رقم الفاتورة العشوائي، فما ينفعش حد يخمّن إيصال غيره
async function Receipt({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  if (!SLUG_RE.test(slug) || !UUID_RE.test(id) || !supabaseConfigured) notFound();

  const db = supabaseAdmin();
  const { data: inv } = await db.from("invoices")
    .select("id, number, issued_at, seller_name, vat_number, total, vat, qr_tlv, order_id, tenant_id, tenants(slug)")
    .eq("id", id).maybeSingle();
  const tenant = inv?.tenants as unknown as { slug: string } | null;
  if (!inv || tenant?.slug !== slug) notFound();

  const { data: credit } = await db.from("credit_notes").select("number, issued_at").eq("invoice_id", inv.id).maybeSingle();
  const { data: order } = await db.from("orders")
    .select("number, payment_method, payment_status, status, order_items(name, qty, unit_price)")
    .eq("id", inv.order_id).eq("tenant_id", inv.tenant_id).maybeSingle();
  if (!order) notFound();

  const tax = Boolean(inv.vat_number);
  const total = Number(inv.total);
  const vat = Number(inv.vat ?? 0);
  const qr = inv.qr_tlv ? await QRCode.toString(inv.qr_tlv, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) : null;
  const items = (order.order_items ?? []) as { name: string; qty: number; unit_price: number }[];

  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-start gap-5 p-5 print:p-0">
      <header className="grid justify-items-center gap-2 pt-4 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-sky-700 text-white"><Truck className="size-6" /></span>
        <h1 className="font-display text-2xl font-bold">{inv.seller_name}</h1>
        <p className="text-sm font-semibold text-ink-2">{tax ? "فاتورة ضريبية مبسّطة" : "إيصال"}</p>
        {tax ? <p className="text-xs text-ink-3">الرقم الضريبي <span dir="ltr" className="num">{inv.vat_number}</span></p> : null}
      </header>

      {order.payment_status === "refunded" ? (
        <p className="rounded-2xl bg-bad-bg p-3 text-center text-sm font-semibold text-bad">{order.status === "cancelled" ? "الطلب اتلغى والفلوس رجعت للعميل." : "الفلوس رجعت للعميل."}
          {credit ? <><br />إشعار دائن رقم <span className="num">{credit.number}</span> · {riyadhTime(credit.issued_at)}</> : null}</p>
      ) : null}

      <section className="grid gap-4 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
        <dl className="grid grid-cols-2 gap-y-1 text-sm">
          <dt className="text-ink-3">رقم الفاتورة</dt><dd className="num text-end font-semibold">{inv.number}</dd>
          <dt className="text-ink-3">رقم الطلب</dt><dd className="num text-end font-semibold">#{order.number}</dd>
          <dt className="text-ink-3">التاريخ</dt><dd className="text-end font-semibold">{riyadhTime(inv.issued_at)}</dd>
          <dt className="text-ink-3">الدفع</dt><dd className="text-end font-semibold">{PAYMENT_LABEL[order.payment_method as keyof typeof PAYMENT_LABEL] ?? ""}</dd>
        </dl>
        <ul className="grid gap-2 border-y border-dashed border-line py-3">
          {items.map((i, k) => (
            <li key={k} className="flex items-baseline gap-2">
              <span className="num font-bold">{i.qty}×</span>
              <span className="min-w-0 flex-1">{i.name}</span>
              <span className="num shrink-0">{money(Number(i.unit_price) * i.qty)}</span>
            </li>
          ))}
        </ul>
        <dl className="grid gap-1 text-sm">
          {tax ? (
            <>
              <div className="flex justify-between"><dt className="text-ink-3">الإجمالي بدون الضريبة</dt><dd className="num">{(total - vat).toFixed(2)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-3">ضريبة القيمة المضافة 15%</dt><dd className="num">{vat.toFixed(2)}</dd></div>
            </>
          ) : null}
          <div className="flex items-baseline justify-between pt-1">
            <dt className="font-semibold">{tax ? "الإجمالي شامل الضريبة" : "الإجمالي"}</dt>
            <dd className="num font-display text-2xl font-bold">{total.toFixed(2)} <small className="text-sm font-normal text-ink-3">ر.س</small></dd>
          </div>
        </dl>
      </section>

      {qr ? (
        <div className="grid justify-items-center gap-2">
          <div className="size-44 rounded-xl bg-white p-2 shadow-sm [&_svg]:size-full" role="img" aria-label="رمز الفاتورة لهيئة الزكاة" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="text-xs text-ink-3">امسح الرمز بتطبيق «الزكاة والضريبة» للتحقق</p>
        </div>
      ) : null}
      <p className="pb-6 text-center text-xs text-ink-3">شكراً لزيارتك · iTruckz</p>
    </main>
  );
}

export default function ReceiptPage(props: PageProps<"/t/[slug]/r/[id]">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Receipt params={props.params} />
    </Suspense>
  );
}
