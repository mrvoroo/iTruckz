"use client";

import { useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Ban, Banknote, LoaderCircle, Phone, ReceiptText, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { advanceOrder, cancelOrder, payOrder, refundOrder, type ActionResult } from "@/app/t/[slug]/order-actions";
import { issueInvoice } from "@/app/t/[slug]/accounts-actions";
import { InvoicePanel } from "@/components/accounts/invoice-panel";
import { StartShiftSheet } from "@/components/accounts/start-shift";
import type { PaymentMethod } from "@/lib/validation";
import { PAYMENT_LABEL, STATUS_LABEL, SUGAR_LABEL, money } from "./labels";
import type { BankAccount } from "./order-screen";

export type OrderCard = {
  id: string; truckId: string; phone: string | null; refundReason: string | null; number: number; status: string; paymentStatus: string; paymentMethod: string; total: number; createdAt: string;
  carType: string | null; carColor: string | null; plate: string | null; cancelReason: string | null;
  items: { name: string; qty: number; sugar: string | null; note: string | null }[];
};

const NEXT: Record<string, { to: "preparing" | "ready" | "delivered"; label: string } | undefined> = {
  new: { to: "preparing", label: "يتجهز" },
  preparing: { to: "ready", label: "جاهز" },
  ready: { to: "delivered", label: "اتسلّم" },
};
const TONE: Record<string, string> = {
  new: "bg-sky-100 text-sky-800", preparing: "bg-amber-100 text-amber-800", ready: "bg-good-bg text-good",
  delivered: "bg-muted text-ink-3", cancelled: "bg-bad-bg text-bad",
};

// قائمة الطلبات: كل طلب عليه الخطوة الجاية بزرار وحد، والدفع قبل التسليم
export function OrdersList({ slug, base, orders, banks, canUnpay }: { slug: string; base: string; orders: OrderCard[]; banks: BankAccount[]; canUnpay: boolean }) {
  const [tab, setTab] = useState<"active" | "done">("active");

  const active = orders.filter((o) => o.status !== "delivered" && o.status !== "cancelled");
  const done = orders.filter((o) => o.status === "delivered" || o.status === "cancelled");
  const list = tab === "active" ? active : done;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-muted p-1" role="tablist">
        {([["active", `شغّالة (${active.length})`], ["done", `خلصت (${done.length})`]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn("h-11 rounded-xl font-semibold", tab === k ? "bg-card text-ink shadow-sm" : "text-ink-3")}>{label}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="rounded-2xl bg-sky-50 p-6 text-center text-ink-2">{tab === "active" ? "مفيش طلبات شغّالة دلوقتي." : "مفيش طلبات خلصت النهارده."}</p>
      ) : null}
      <ul className="grid gap-3">
        <AnimatePresence initial={false}>
          {list.map((o) => (
            <motion.li key={o.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
              <Order slug={slug} base={base} o={o} banks={banks} canUnpay={canUnpay} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function Order({ slug, base, o, banks, canUnpay }: { slug: string; base: string; o: OrderCard; banks: BankAccount[]; canUnpay: boolean }) {
  const [panel, setPanel] = useState<"pay" | "cancel" | "refund" | "invoice" | null>(null);
  const [invoice, setInvoice] = useState<{ url: string; number: number } | null>(null);
  const [bankId, setBankId] = useState<string | null>(banks.find((b) => b.isDefault)?.id ?? banks[0]?.id ?? null);
  const [reason, setReason] = useState("");
  const [refunded, setRefunded] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  // خطوة كاش احتاجت وردية: نحفظها ونكمّلها بعد الفتح
  const [retry, setRetry] = useState<(() => Promise<ActionResult>) | null>(null);
  // رقم الدفعة ثابت لنفس الاختيار، فلو الرد ضاع وداس تاني ما تتسجلش مرتين
  const payment = useRef<{ key: string; id: string } | null>(null);
  const pay = (method: PaymentMethod) => {
    const bank = method === "transfer" ? bankId : null;
    const key = `${method}:${bank ?? ""}`;
    if (payment.current?.key !== key) payment.current = { key, id: crypto.randomUUID() };
    const { id } = payment.current;
    run(() => payOrder(slug, o.id, id, method, bank));
  };
  const [pending, start] = useTransition();
  const next = NEXT[o.status];
  const paid = o.paymentStatus === "paid";
  const closed = o.status === "delivered" || o.status === "cancelled";
  const time = new Date(o.createdAt).toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });
  const car = [o.carType, o.carColor, o.plate].filter(Boolean).join(" · ");

  const run = (fn: () => Promise<ActionResult>) => start(async () => {
    setError(null);
    const r = await fn();
    if (r.code === "shift_required") setRetry(() => fn);
    else if (r.error) setError(r.error);
    else setPanel(null);
  });

  return (
    <article className={cn("grid gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]", closed && "opacity-75")}>
      <header className="flex items-center gap-2">
        <span className="num font-display text-2xl font-bold">#{o.number}</span>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", TONE[o.status])}>{STATUS_LABEL[o.status]}</span>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", paid ? "bg-good-bg text-good" : o.paymentStatus === "refunded" ? "bg-muted text-ink-2" : "bg-warn-bg text-warn")}>
          {paid ? `مدفوع · ${PAYMENT_LABEL[o.paymentMethod as PaymentMethod] ?? ""}` : o.paymentStatus === "refunded" ? "الفلوس اترجعت" : "مش مدفوع"}
        </span>
        <span className="ms-auto text-xs text-ink-3">{time}</span>
      </header>
      {retry ? <StartShiftSheet slug={slug} truckId={o.truckId} onClose={() => setRetry(null)} onOpened={() => { setRetry(null); run(retry); }} /> : null}
      {car || o.phone ? (
        <div className="flex items-center gap-2">
          <p className="flex-1 font-semibold text-ink-2">{car}</p>
          {o.phone ? <a href={`tel:${o.phone}`} className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-sky-700"><Phone className="size-4" /> اتصل</a> : null}
        </div>
      ) : null}
      <ul className="grid gap-1 text-sm">
        {o.items.map((i, k) => (
          <li key={k} className="flex flex-wrap items-baseline gap-x-2">
            <span className="num font-bold">{i.qty}×</span>
            <span className="font-semibold">{i.name}</span>
            {i.sugar && i.sugar !== "normal" ? <span className="text-amber-700">سكر {SUGAR_LABEL[i.sugar as keyof typeof SUGAR_LABEL]}</span> : null}
            {i.note ? <span className="text-ink-3">«{i.note}»</span> : null}
          </li>
        ))}
      </ul>
      {o.status === "cancelled" && o.cancelReason ? <p className="text-sm text-bad">سبب الإلغاء: {o.cancelReason}</p> : null}
      {o.refundReason ? <p className="text-sm text-bad">سبب المرتجع: {o.refundReason}</p> : null}
      <div className="flex items-center justify-between">
        <span className="text-sm text-ink-3">الإجمالي</span>
        <span className="num font-display text-xl font-bold">{money(o.total)} <small className="text-sm font-normal text-ink-3">ر.س</small></span>
      </div>

      {!closed ? (
        <div className="flex gap-2">
          {!paid ? (
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setPanel(panel === "pay" ? null : "pay")}><Banknote /> اتدفع</Button>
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
      {next?.to === "delivered" && !paid ? <p className="-mt-1 text-xs text-ink-3">لازم يتدفع الأول قبل التسليم.</p> : null}
      {paid ? (
        <Button variant="ghost" size="sm" className="justify-self-start text-sky-700" disabled={pending}
          onClick={() => {
            if (panel === "invoice") { setPanel(null); return; }
            start(async () => {
              setError(null);
              const r = await issueInvoice(slug, o.id);
              if (r.error || !r.id) { setError(r.error ?? "ما قدرناش نطلّع الفاتورة"); return; }
              setInvoice({ url: `${window.location.origin}${base}/r/${r.id}`, number: r.number ?? 0 });
              setPanel("invoice");
            });
          }}>
          <ReceiptText /> {panel === "invoice" ? "اقفل الفاتورة" : "الفاتورة"}
        </Button>
      ) : null}
      {panel === "invoice" && invoice ? <InvoicePanel url={invoice.url} number={invoice.number} /> : null}

      {panel === "pay" ? (
        <div className="grid gap-2 rounded-xl bg-sky-50 p-3">
          <div className="grid grid-cols-3 gap-2">
            {(["cash", "card", "transfer"] as const).map((k) => (
              <Button key={k} variant="outline" disabled={pending || (k === "transfer" && !bankId)} onClick={() => pay(k)}>
                {PAYMENT_LABEL[k]}
              </Button>
            ))}
          </div>
          {banks.length > 1 ? (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="حساب التحويل">
              {banks.map((b) => (
                <button key={b.id} type="button" role="radio" aria-checked={bankId === b.id} onClick={() => setBankId(b.id)}
                  className={cn("rounded-full border-2 px-3 py-1.5 text-sm font-semibold", bankId === b.id ? "border-sky-600 bg-card text-sky-800" : "border-line bg-card text-ink-2")}>
                  تحويل: {b.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {panel === "cancel" ? (
        <form className="grid gap-3 rounded-xl bg-bad-bg/60 p-3" onSubmit={(e) => { e.preventDefault(); run(() => cancelOrder(slug, o.id, reason, paid ? refunded : null)); }}>
          {paid ? (
            <fieldset className="grid gap-2">
              <legend className="mb-2 font-semibold text-ink">الطلب مدفوع <span className="num">{money(o.total)}</span> ر.س. رجّعت الفلوس للعميل؟</legend>
              <div className="grid grid-cols-2 gap-2" role="radiogroup">
                {([[true, "أيوه، رجّعتها"], [false, "لأ، ما رجّعتش"]] as const).map(([v, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={refunded === v} onClick={() => setRefunded(v)}
                    className={cn("h-12 rounded-xl border-2 bg-card font-semibold", refunded === v ? "border-bad text-bad" : "border-line text-ink-2")}>{label}</button>
                ))}
              </div>
              {refunded === false ? <p className="text-xs text-ink-3">الفلوس هتفضل محسوبة في الدرج وفي سجل العميل.</p> : null}
              {refunded === true ? <p className="text-xs text-ink-3">الفلوس بترجع بنفس الطريقة اللي اتدفعت بيها، وبتتشال من الدرج ومن سجل العميل.</p> : null}
            </fieldset>
          ) : null}
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الإلغاء (مثلاً: العميل مشي)" autoFocus maxLength={140} aria-label="سبب الإلغاء" className="bg-card" />
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" className="flex-1" disabled={pending || !reason.trim() || (paid && refunded === null)}>
              {pending ? <LoaderCircle className="animate-spin" /> : null} إلغاء الطلب
            </Button>
            <Button type="button" variant="outline" onClick={() => setPanel(null)}>رجوع</Button>
          </div>
        </form>
      ) : null}
      {o.status === "delivered" && paid && canUnpay && panel !== "refund" ? (
        <Button variant="ghost" size="sm" className="justify-self-start text-bad" onClick={() => { setReason(""); setPanel("refund"); }}><Undo2 /> رجّع الفلوس</Button>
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
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </article>
  );
}
