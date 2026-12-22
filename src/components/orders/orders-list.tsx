"use client";

import { useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BadgePercent, Ban, Banknote, Car, ClipboardList, LoaderCircle, PencilLine, Phone, ReceiptText, Repeat2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge, Choice, EmptyState, Notice } from "@/components/kit";
import { Sheet } from "@/components/ui/sheet";
import { advanceOrder, cancelOrder, changePaymentMethod, discountOrder, payOrder, refundOrder, type ActionResult } from "@/app/t/[slug]/order-actions";
import { issueInvoice } from "@/app/t/[slug]/accounts-actions";
import { InvoicePanel } from "@/components/accounts/invoice-panel";
import { StartShiftSheet } from "@/components/accounts/start-shift";
import type { PaymentMethod } from "@/lib/validation";
import { toHalalas } from "@/lib/halalas";
import type { MenuCategory, MenuProduct } from "@/lib/menu";
import { CarTag } from "./car-tag";
import { OrderCarSheet } from "./order-car-sheet";
import { DiscountSheet, type DiscountRules } from "./discount-form";
import { EditOrderSheet } from "./edit-order";
import { PAYMENT_LABEL, STATUS_LABEL, money } from "./labels";
import { OrderLines, type OrderItem, type RemovedItem } from "./order-lines";
import { PayFields, payParts, startPay, toParts, type BankAccount } from "./pay-fields";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

export type OrderCard = {
  id: string; truckId: string; phone: string | null; refundReason: string | null; number: number; status: string; paymentStatus: string; paymentMethod: string; total: number; createdAt: string;
  carType: string | null; carColor: string | null; plate: string | null; cancelReason: string | null;
  subtotal: number; discount: number; discountReason: string | null; prepared: boolean; split: boolean;
  items: OrderItem[]; removed: RemovedItem[];
};

const NEXT: Record<string, { to: "preparing" | "ready" | "delivered"; label: string } | undefined> = {
  new: { to: "preparing", label: "يتجهز" },
  preparing: { to: "ready", label: "جاهز" },
  ready: { to: "delivered", label: "تم التسليم" },
};
const TONE = { new: "info", preparing: "warn", ready: "good", delivered: "muted", cancelled: "bad" } as const;
type Shared = { slug: string; base: string; banks: BankAccount[]; canUnpay: boolean; menu: { categories: MenuCategory[]; products: MenuProduct[] }; rules: DiscountRules };

// قائمة الطلبات: كل طلب عليه الخطوة الجاية بزرار وحد، والدفع قبل التسليم
export function OrdersList({ orders, ...shared }: Shared & { orders: OrderCard[] }) {
  const [tab, setTab] = useState<"active" | "done">("active");

  const active = orders.filter((o) => o.status !== "delivered" && o.status !== "cancelled");
  const done = orders.filter((o) => o.status === "delivered" || o.status === "cancelled");
  const list = tab === "active" ? active : done;

  return (
    <div className="grid gap-4">
      <div className="mx-auto grid w-full max-w-xl grid-cols-2 gap-1 rounded-2xl bg-muted p-1" role="tablist">
        {([["active", `شغّالة (${active.length})`], ["done", `خلصت (${done.length})`]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn("h-12 rounded-xl font-semibold transition-colors", tab === k ? "bg-card text-sky-800 shadow-sm" : "text-ink-3")}>{label}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <EmptyState icon={ClipboardList} title={tab === "active" ? "ما فيه طلبات شغّالة" : "ما خلص شي اليوم"} text={tab === "active" ? "أي طلب جديد يطلع هنا فوراً." : "الطلبات اللي تنسلّم أو تنلغى تلقاها هنا."} />
      ) : null}
      <ul className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <AnimatePresence initial={false}>
          {list.map((o) => (
            <motion.li key={o.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <Order o={o} {...shared} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function Order({ slug, base, o, banks, canUnpay, menu, rules }: Shared & { o: OrderCard }) {
  const [panel, setPanel] = useState<"cancel" | "refund" | "invoice" | null>(null);
  const [sheet, setSheet] = useState<"pay" | "discount" | "edit" | "method" | "car" | null>(null);
  const [invoice, setInvoice] = useState<{ url: string; number: number } | null>(null);
  const [reason, setReason] = useState("");
  const [refunded, setRefunded] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  // خطوة كاش احتاجت وردية: نحفظها ونكمّلها بعد الفتح
  const [retry, setRetry] = useState<(() => Promise<ActionResult>) | null>(null);
  const [pending, start] = useTransition();
  const next = NEXT[o.status];
  const paid = o.paymentStatus === "paid";
  const free = paid && o.discount > 0 && o.total === 0;
  const closed = o.status === "delivered" || o.status === "cancelled";
  const time = new Date(o.createdAt).toLocaleTimeString("ar-SA-u-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });
  const car = o.carType || o.carColor || o.plate;

  const run = (fn: () => Promise<ActionResult>) => start(async () => {
    setError(null);
    const r = await safely(fn());
    if (r.code === "shift_required") setRetry(() => fn);
    else if (r.error) setError(r.error);
    else { setPanel(null); setSheet(null); }
  });

  return (
    <article className={cn("grid grid-cols-1 gap-3 rounded-[var(--radius-card)] bg-card p-4 ring-1", closed ? "ring-line" : "shadow-[var(--shadow-card)] ring-line/70")}>
      <header className="flex items-center gap-2">
        <span className="num font-display text-2xl font-bold">#{o.number}</span>
        <Badge tone={TONE[o.status as keyof typeof TONE] ?? "muted"}>{STATUS_LABEL[o.status]}</Badge>
        <Badge tone={paid ? "good" : o.paymentStatus === "refunded" ? "muted" : "warn"}>
          {free ? "مجاني" : paid ? `مدفوع · ${o.split ? "أكثر من طريقة" : PAYMENT_LABEL[o.paymentMethod as PaymentMethod] ?? ""}` : o.paymentStatus === "refunded" ? "رجعت الفلوس" : "ما اندفع"}
        </Badge>
        <span className="ms-auto shrink-0 whitespace-nowrap text-xs text-ink-3">{time}</span>
      </header>
      {retry ? <StartShiftSheet slug={slug} truckId={o.truckId} onClose={() => setRetry(null)} onOpened={() => { setRetry(null); run(retry); }} /> : null}
      {car || o.phone || !closed ? (
        <div className="flex items-center gap-2">
          {car ? <CarTag className="flex-1" type={o.carType} color={o.carColor} plate={o.plate} /> : null}
          {!closed ? (o.carType ? <Button size="icon" variant="ghost" className="-my-1 text-ink-3" aria-label="عدّل السيارة" onClick={() => setSheet("car")}><PencilLine /></Button>
            : <Button variant="secondary" className={cn(!car && "flex-1")} onClick={() => setSheet("car")}><Car /> حدد السيارة</Button>) : null}
          {o.phone ? <a href={`tel:${o.phone}`} className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-sky-50 px-3 text-sm font-semibold text-sky-700"><Phone className="size-4" /> اتصل</a> : null}
        </div>
      ) : null}
      <OrderLines items={o.items} removed={o.removed} />
      {o.status === "cancelled" && o.cancelReason ? <p className="text-sm text-bad">سبب الإلغاء: {o.cancelReason}</p> : null}
      {o.refundReason ? <p className="text-sm text-bad">سبب المرتجع: {o.refundReason}</p> : null}
      {o.discount > 0 ? (
        <dl className="-mb-1 grid gap-0.5 text-sm">
          <div className="flex justify-between text-ink-3"><dt>المجموع</dt><dd className="num">{money(o.subtotal)}</dd></div>
          <div className="flex justify-between gap-3 font-semibold text-good"><dt className="min-w-0 truncate">خصم{o.discountReason ? ` · ${o.discountReason}` : ""}</dt><dd className="num">−{money(o.discount)}</dd></div>
        </dl>
      ) : null}
      <div className="flex items-center justify-between border-t border-line pt-3">
        <span className="text-sm text-ink-3">الإجمالي</span>
        <span className="font-display text-2xl font-bold"><span className="num">{money(o.total)}</span> <small className="text-sm font-normal text-ink-3">ر.س</small></span>
      </div>

      {!closed ? (
        <div className="flex gap-2">
          {!paid ? (
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => { setError(null); setSheet("pay"); }}><Banknote /> ادفع</Button>
          ) : null}
          {next ? (
            <Button size="lg" className="flex-1" disabled={pending || (next.to === "delivered" && !paid)} onClick={() => run(() => advanceOrder(slug, o.id, next.to))}>
              {pending ? <LoaderCircle className="animate-spin" /> : null} {next.label}
            </Button>
          ) : null}
          {!paid || canUnpay ? (
            <Button size="icon" variant="ghost" aria-label="إلغاء الطلب" onClick={() => { setPanel(panel === "cancel" ? null : "cancel"); setRefunded(null); }}><Ban className="text-bad" /></Button>
          ) : null}
        </div>
      ) : null}
      {next?.to === "delivered" && !paid ? <p className="-mt-1 text-xs text-ink-3">لازم يندفع قبل التسليم.</p> : null}
      {!closed && !paid ? (
        <div className="-mx-2 -my-1.5 flex flex-wrap">
          <Button variant="ghost" className="px-3 text-sm text-sky-700" onClick={() => setSheet("edit")}><PencilLine /> عدّل الطلب</Button>
          {o.discount === 0 ? <Button variant="ghost" className="px-3 text-sm text-sky-700" onClick={() => setSheet("discount")}><BadgePercent /> خصم</Button> : null}
        </div>
      ) : null}
      {paid && !free ? (
        <div className="-mx-2 -my-1.5 flex flex-wrap">
        <Button variant="ghost" className="px-3 text-sm text-sky-700" disabled={pending}
          onClick={() => {
            if (panel === "invoice") { setPanel(null); return; }
            start(async () => {
              setError(null);
              const r = await safely(issueInvoice(slug, o.id));
              if (r.error || !r.id) { setError(r.error ?? "ما قدرنا نطلّع الفاتورة"); return; }
              setInvoice({ url: `${window.location.origin}${base}/r/${r.id}`, number: r.number ?? 0 });
              setPanel("invoice");
            });
          }}>
          <ReceiptText /> {panel === "invoice" ? "اقفل الفاتورة" : "الفاتورة"}
        </Button>
        {canUnpay && o.status !== "cancelled" ? <Button variant="ghost" className="px-3 text-sm text-sky-700" onClick={() => { setError(null); setSheet("method"); }}><Repeat2 /> غيّر طريقة الدفع</Button> : null}
        </div>
      ) : null}
      {panel === "invoice" && invoice ? <InvoicePanel url={invoice.url} number={invoice.number} /> : null}

      {sheet === "car" ? <OrderCarSheet slug={slug} orderId={o.id} type={o.carType ?? ""} color={o.carColor ?? ""} onClose={() => setSheet(null)} onSaved={() => setSheet(null)} /> : null}
      {sheet === "pay" ? <PaySheet o={o} banks={banks} pending={pending} error={error} onClose={() => setSheet(null)} onPay={(parts) => run(() => payOrder(slug, o.id, parts))} /> : null}
      {sheet === "edit" ? <EditOrderSheet slug={slug} order={o} menu={menu} onClose={() => setSheet(null)} /> : null}
      {sheet === "discount" ? (
        <DiscountSheet slug={slug} orderId={o.id} subtotal={toHalalas(o.subtotal)} rules={rules} submitLabel="أكّد الخصم" onClose={() => setSheet(null)}
          onApply={async (d) => { const r = await safely(discountOrder(slug, o.id, d)); if (!r.error) setSheet(null); return r; }} />
      ) : null}
      {sheet === "method" ? <MethodSheet o={o} banks={banks} pending={pending} error={error} onClose={() => setSheet(null)} onSave={(m, bank, why) => run(() => changePaymentMethod(slug, o.id, m, bank, why))} /> : null}
      {panel === "cancel" ? (
        <form className="grid gap-3 rounded-xl bg-bad-bg/60 p-3" onSubmit={(e) => { e.preventDefault(); run(() => cancelOrder(slug, o.id, reason, paid && !free ? refunded : null)); }}>
          {paid && !free ? (
            <fieldset className="grid gap-2">
              <legend className="mb-2 font-semibold text-ink">الطلب مدفوع <span className="num">{money(o.total)}</span> ر.س. رجّعت الفلوس للعميل؟</legend>
              <div className="grid grid-cols-2 gap-2" role="radiogroup">
                {([[true, "إيه، رجّعتها"], [false, "لا، ما رجّعتها"]] as const).map(([v, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={refunded === v} onClick={() => setRefunded(v)}
                    className={cn("h-12 rounded-xl border-2 bg-card font-semibold", refunded === v ? "border-bad text-bad" : "border-line text-ink-2")}>{label}</button>
                ))}
              </div>
              {refunded === false ? <p className="text-xs text-ink-3">الفلوس تبقى محسوبة في الدرج وفي سجل العميل.</p> : null}
              {refunded === true ? <p className="text-xs text-ink-3">الفلوس ترجع بنفس طريقة الدفع، وتنشال من الدرج ومن سجل العميل.</p> : null}
            </fieldset>
          ) : null}
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الإلغاء (مثلاً: العميل مشي)" autoFocus maxLength={140} aria-label="سبب الإلغاء" className="bg-card" />
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" className="flex-1" disabled={pending || !reason.trim() || (paid && !free && refunded === null)}>
              {pending ? <LoaderCircle className="animate-spin" /> : null} إلغاء الطلب
            </Button>
            <Button type="button" variant="outline" onClick={() => setPanel(null)}>رجوع</Button>
          </div>
        </form>
      ) : null}
      {o.status === "delivered" && paid && !free && canUnpay && panel !== "refund" ? (
        <Button variant="ghost" className="-mt-2 justify-self-start px-3 text-sm text-bad" onClick={() => { setReason(""); setPanel("refund"); }}><Undo2 /> رجّع الفلوس</Button>
      ) : null}
      {panel === "refund" ? (
        <form className="grid gap-3 rounded-xl bg-bad-bg/60 p-3" onSubmit={(e) => { e.preventDefault(); run(() => refundOrder(slug, o.id, reason)); }}>
          <p className="font-semibold">ترجّع للعميل <span className="num">{money(o.total)}</span> ر.س كاملة، بنفس طريقة الدفع.</p>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب المرتجع" autoFocus maxLength={140} aria-label="سبب المرتجع" className="bg-card" />
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" className="flex-1" disabled={pending || !reason.trim()}>{pending ? <LoaderCircle className="animate-spin" /> : null} رجّع الفلوس</Button>
            <Button type="button" variant="outline" onClick={() => setPanel(null)}>رجوع</Button>
          </div>
        </form>
      ) : null}
      {error && !sheet ? <ErrorNote text={error} /> : null}
    </article>
  );
}

function PaySheet({ o, banks, pending, error, onPay, onClose }: { o: OrderCard; banks: BankAccount[]; pending: boolean; error: string | null; onPay: (parts: unknown) => void; onClose: () => void }) {
  const [pay, setPay] = useState(() => startPay(banks));
  // رقم كل دفعة ثابت لنفس الاختيار، فلو الرد ضاع وداس مرة ثانية ما تتسجل مرتين
  const ids = useRef(new Map<string, string>());
  const idOf = (key: string) => {
    if (!ids.current.has(key)) ids.current.set(key, crypto.randomUUID());
    return ids.current.get(key)!;
  };
  const total = toHalalas(o.total);
  return (
    <Sheet title={<>دفع طلب <span className="num">#{o.number}</span></>} onClose={onClose} footer={
      <Button type="button" size="xl" className="w-full" disabled={pending || !payParts(pay, total)} onClick={() => onPay(toParts(pay, total, idOf))}>
        {pending ? <LoaderCircle className="animate-spin" /> : null} اندفع <span className="num">{money(o.total)}</span> ر.س
      </Button>
    }>
      <p className="text-center font-display text-4xl font-bold"><span className="num">{money(o.total)}</span> <small className="text-lg font-normal text-ink-3">ر.س</small></p>
      <PayFields total={total} pay={pay} onChange={setPay} banks={banks} />
      {error ? <ErrorNote text={error} /> : null}
    </Sheet>
  );
}

/** تصحيح طريقة الدفع بعد ما اندفع: للمدير، وبسبب ينكتب في السجل */
function MethodSheet({ o, banks, pending, error, onSave, onClose }: {
  o: OrderCard; banks: BankAccount[]; pending: boolean; error: string | null; onSave: (m: PaymentMethod, bank: string | null, why: string) => void; onClose: () => void;
}) {
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [bank, setBank] = useState(startPay(banks).bankId);
  const [why, setWhy] = useState("");
  return (
    <Sheet title="غيّر طريقة الدفع" onClose={onClose} footer={
      <Button type="submit" form={`method-${o.id}`} size="xl" className="w-full" disabled={pending || !method || !why.trim() || (method === "transfer" && !bank)}>{pending ? <LoaderCircle className="animate-spin" /> : null} احفظ</Button>
    }>
      <form id={`method-${o.id}`} className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (method) onSave(method, bank, why); }}>
        <p className="-mt-2 text-sm text-ink-3">المسجّل الحين: {o.split ? "أكثر من طريقة" : PAYMENT_LABEL[o.paymentMethod as PaymentMethod]}. المبلغ كله ({money(o.total)} ر.س) ينتقل للطريقة الجديدة، وصاحب العربة يوصله تنبيه.</p>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="الطريقة الصحيحة">
          {(["cash", "card", "transfer"] as const).map((k) => <Choice key={k} on={method === k} className="rounded-2xl px-1" disabled={!o.split && o.paymentMethod === k && k !== "transfer"} onClick={() => setMethod(k)}>{PAYMENT_LABEL[k]}</Choice>)}
        </div>
        {method === "transfer" ? (
          banks.length ? <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="الحساب">{banks.map((b) => <Choice key={b.id} on={bank === b.id} onClick={() => setBank(b.id)}>{b.label}</Choice>)}</div>
            : <Notice tone="warn">ما فيه حسابات بنكية. أضفها من «الحسابات البنكية».</Notice>
        ) : null}
        <Input value={why} onChange={(e) => setWhy(e.target.value.slice(0, 200))} placeholder="ليش؟ (مثلاً: انكتب كاش بالغلط)" aria-label="سبب التغيير" />
        {error ? <ErrorNote text={error} /> : null}
      </form>
    </Sheet>
  );
}
