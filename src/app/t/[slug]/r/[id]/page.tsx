import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Undo2 } from "lucide-react";
import { Awning, Notice } from "@/components/kit";
import { cn } from "@/lib/utils";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseConfigured } from "@/lib/env";
import { AutoRefresh } from "@/components/accounts/auto-refresh";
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
    .select("number, payment_method, payment_status, status, subtotal, discount_amount, order_items(name, qty, unit_price, order_item_options(name, is_default, n))")
    .eq("id", inv.order_id).eq("tenant_id", inv.tenant_id).maybeSingle();
  if (!order) notFound();

  const tax = Boolean(inv.vat_number);
  const total = Number(inv.total);
  const vat = Number(inv.vat ?? 0);
  // العربة المربوطة: الرمز المختوم من الطابور. لو لسه بيتختم ما نعرضش رمز ناقص
  const { data: stamped, error: stampError } = tax ? await db.rpc("einvoice_receipt", { p_invoice: inv.id }) : { data: null, error: null };
  if (stampError) console.error("einvoice_receipt", inv.id, stampError.message); // الإيصال ما يقعش: يفضل الرمز القديم
  const stamp = (stamped ?? { state: "none" }) as { state: "ready" | "pending" | "none"; qr?: string };
  const code = stamp.state === "ready" ? stamp.qr : stamp.state === "none" ? inv.qr_tlv : null;
  const qr = code ? await QRCode.toString(code, { type: "svg", margin: 1, errorCorrectionLevel: stamp.state === "ready" ? "L" : "M" }) : null;
  const items = (order.order_items ?? []) as { name: string; qty: number; unit_price: number; order_item_options: { name: string; is_default: boolean; n: number }[] }[];
  const discount = Number(order.discount_amount);

  const refunded = order.payment_status === "refunded";

  return (
    <main className="min-h-dvh bg-night-900 px-4 py-8 print:bg-white print:p-0">
      <div className="mx-auto grid max-w-sm gap-5">
        {/* ورقة الإيصال: طالعة من شباك العربة */}
        <article className="receipt-edge relative bg-white pb-8 text-ink print:[mask:none]">
          <Awning className="h-8 print:hidden" />
          <div className="grid gap-5 px-6 pt-6">
            <header className="grid justify-items-center gap-1 text-center">
              <h1 className="font-display text-3xl font-bold leading-tight">{inv.seller_name}</h1>
              <p className="font-semibold text-ink-2">{tax ? "فاتورة ضريبية مبسّطة" : "إيصال"}</p>
              {tax ? <p className="text-sm text-ink-3">الرقم الضريبي <span dir="ltr" className="num">{inv.vat_number}</span></p> : null}
            </header>

            {refunded ? (
              <Notice tone="bad" icon={Undo2}>{order.status === "cancelled" ? "انلغى هذا الطلب ورجعت الفلوس." : "رجعت الفلوس للعميل."}
                {credit ? <><br />إشعار دائن رقم <span className="num">{credit.number}</span> · {riyadhTime(credit.issued_at)}</> : null}</Notice>
            ) : null}

            <div className="grid justify-items-center gap-1 rounded-2xl bg-muted py-4 text-center">
              <span className="text-sm text-ink-3">رقم طلبك</span>
              <span className="num font-display text-5xl font-bold leading-none">#{order.number}</span>
            </div>

            <ul className="grid gap-2.5 border-y-2 border-dashed border-line py-4">
              {items.map((i, k) => (
                <li key={k} className="flex items-baseline gap-2">
                  <span className="num w-7 shrink-0 font-bold">{i.qty}×</span>
                  <span className="min-w-0 flex-1 font-semibold">{i.name}
                    {i.order_item_options.some((o) => !o.is_default) ? <span className="block text-sm font-normal text-ink-3">{i.order_item_options.filter((o) => !o.is_default).sort((a, b) => a.n - b.n).map((o) => o.name).join("، ")}</span> : null}</span>
                  <span className="num shrink-0">{money(Number(i.unit_price) * i.qty)}</span>
                </li>
              ))}
            </ul>
            <dl className="grid gap-1.5 text-sm">
              {discount > 0 ? (
                <>
                  <div className="flex justify-between"><dt className="text-ink-3">المجموع</dt><dd className="num">{Number(order.subtotal).toFixed(2)}</dd></div>
                  <div className="flex justify-between font-semibold text-good"><dt>خصم</dt><dd className="num">-{discount.toFixed(2)}</dd></div>
                </>
              ) : null}
              {tax ? (
                <>
                  <div className="flex justify-between"><dt className="text-ink-3">الإجمالي بدون الضريبة</dt><dd className="num">{(total - vat).toFixed(2)}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-3">ضريبة القيمة المضافة 15%</dt><dd className="num">{vat.toFixed(2)}</dd></div>
                </>
              ) : null}
              <div className="flex items-baseline justify-between pt-1">
                <dt className="text-base font-bold">{tax ? "الإجمالي شامل الضريبة" : "الإجمالي"}</dt>
                <dd className={cn("font-display text-4xl font-bold", refunded && "line-through opacity-60")}><span className="num">{total.toFixed(2)}</span> <small className="text-base font-normal text-ink-3">ر.س</small></dd>
              </div>
            </dl>
            <dl className="grid gap-1.5 border-t-2 border-dashed border-line pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-ink-3">الدفع</dt><dd className="font-semibold">{PAYMENT_LABEL[order.payment_method as keyof typeof PAYMENT_LABEL] ?? ""}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-3">التاريخ</dt><dd className="font-semibold">{riyadhTime(inv.issued_at)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-3">رقم الفاتورة</dt><dd className="num font-semibold">{inv.number}</dd></div>
            </dl>

            {qr ? (
              <div className="grid justify-items-center gap-2">
                <div className={cn("[&_svg]:size-full", stamp.state === "ready" ? "size-64" : "size-44")} role="img" aria-label="رمز الفاتورة لهيئة الزكاة" dangerouslySetInnerHTML={{ __html: qr }} />
                <p className="text-xs text-ink-3">امسح الرمز بتطبيق «الزكاة والضريبة» للتحقق</p>
              </div>
            ) : null}
            {stamp.state === "pending" ? (
              <div className="grid justify-items-center gap-2 rounded-2xl bg-muted px-4 py-5 text-center" role="status">
                <p className="font-semibold">رمز الفاتورة يتجهّز</p>
                <p className="text-sm text-ink-3">يظهر هنا لحاله خلال دقيقة أو دقيقتين.</p>
                <AutoRefresh seconds={20} times={15} />
              </div>
            ) : null}
            <p className="text-center font-display text-lg font-bold">شكراً لزيارتك، ونشوفك على خير</p>
          </div>
        </article>
        <p className="text-center text-sm text-night-ink-2 print:hidden">الإيصال من iTruckz</p>
      </div>
    </main>
  );
}

export default function ReceiptPage(props: PageProps<"/t/[slug]/r/[id]">) {
  return (
    <Suspense fallback={<main className="min-h-dvh bg-night-900 px-4 py-8" role="status" aria-label="جاري التحميل"><div className="mx-auto h-[36rem] max-w-sm bg-white/90" /></main>}>
      <Receipt params={props.params} />
    </Suspense>
  );
}
