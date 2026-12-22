"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { BadgePercent, Check, ChevronDown, CircleAlert, CloudOff, History, LoaderCircle, Minus, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Choice, Notice } from "@/components/kit";
import { lookupCustomer, type CustomerInfo } from "@/app/t/[slug]/order-actions";
import { StartShiftSheet } from "@/components/accounts/start-shift";
import { queueOrder, sendQueued, takeBack, localCustomer, rememberCustomer } from "@/lib/offline/sync";
import { discountOf, exact, sar, withinLimit } from "@/lib/halalas";
import { addLine, defaultOptions, keepValid, missingGroup, needsChoice, optionNames, unitHalalas, type CartLine, type MenuCategory, type MenuProduct } from "@/lib/menu";
import type { Discount } from "@/lib/validation";
import { DiscountSheet, type DiscountRules } from "./discount-form";
import { GroupChoices, OptionsSheet } from "./options-sheet";
import { PayFields, payParts, startPay, toParts, type BankAccount } from "./pay-fields";
import { ProductGrid } from "./product-grid";
import { CAR_TYPES, CAR_COLORS, money } from "./labels";

// شاشة الطلب: السيارة فوق، المنتجات في النص، والسلة تحت. الهدف: طلب كامل في أقل من 10 ثواني.
export function OrderScreen({ slug, truckId, menuAt, categories, products, banks, rules }: {
  slug: string; truckId: string; menuAt: string; categories: MenuCategory[]; products: MenuProduct[]; banks: BankAccount[]; rules: DiscountRules;
}) {
  const router = useRouter();
  const [plate, setPlate] = useState("");
  const [carType, setCarType] = useState("");
  const [carColor, setCarColor] = useState("");
  const [phone, setPhone] = useState("");
  const [showPhone, setShowPhone] = useState(false);
  const [customer, setCustomer] = useState<{ plate: string; info: CustomerInfo | null } | null>(null);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [pay, setPay] = useState(() => startPay(banks));
  const [discount, setDiscount] = useState<{ d: Discount; approvedMax: number | null } | null>(null);
  const [discountOpen, setDiscountOpen] = useState(false);
  // المنتج المفتوح في ورقة الاختيارات. lineId = تعديل سطر موجود
  const [choosing, setChoosing] = useState<{ product: MenuProduct; lineId?: string } | null>(null);
  // رقم الطلب ثابت من أوله، فلو جرّب مرة ثانية بعد خطأ ما يتكرر، وموافقة المدير على الخصم مربوطة فيه
  const [orderId, setOrderId] = useState(() => crypto.randomUUID() as string);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ number?: number; total: string; queued?: boolean } | null>(null);
  const [needShift, setNeedShift] = useState(false);
  const [pending, start] = useTransition();

  // السلة دايماً على المنيو الحالي: اللي انشال منه يطيح لحاله
  const cart = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return lines.flatMap((l) => { const p = byId.get(l.productId); return p ? [{ ...l, p, options: keepValid(p, l.options) }] : []; });
  }, [lines, products]);
  const count = cart.reduce((s, l) => s + l.qty, 0);
  const subtotal = cart.reduce((s, l) => s + l.qty * unitHalalas(l.p, l.options), 0);
  const off = discount ? discountOf(subtotal, discount.d.kind, discount.d.value) : 0;
  const total = subtotal - off;
  const free = count > 0 && off > 0 && total === 0;
  const paying = !free && (pay.methods.length > 0 || pay.split);
  const parts = paying ? payParts(pay, total) : null;
  // السلة تغيّرت بعد الخصم؟
  const discountBad = !discount ? null
    : total < 0 ? "الخصم صار أكبر من الطلب. عدّله أو شيله."
    : !rules.manager && !withinLimit(subtotal, off, rules.limit) && off > (discount.approvedMax ?? 0) ? "الطلب تغيّر والخصم يحتاج موافقة المدير من جديد." : null;
  const soldOut = cart.find((l) => l.p.soldOut);
  const blocked = soldOut ? `«${soldOut.p.name}» خلص اليوم. شيله من السلة.` : discountBad;

  // اللوحة القديمة: نجيب سجل العميل بعد ما يوقف كتابة
  useEffect(() => {
    const clean = plate.replace(/\s+/g, "");
    if (clean.length < 3) return;
    let live = true;
    const t = setTimeout(async () => {
      // من السيرفر لو فيه نت، ولو لأ (أو السيرفر ما ردّش) من النسخة اللي على الجهاز
      const remote = navigator.onLine ? await lookupCustomer(slug, plate).catch(() => undefined) : undefined;
      const info = remote !== undefined ? remote : await localCustomer(slug, plate).catch(() => null);
      if (!live) return;
      setCustomer({ plate, info });
      if (info) {
        if (info.car_type) setCarType((v) => v || info.car_type!);
        if (info.car_color) setCarColor((v) => v || info.car_color!);
        if (info.phone) setPhone((v) => v || info.phone!);
      }
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [plate, slug]);
  const known = customer?.plate === plate ? customer.info : null;

  const add = (p: MenuProduct, options: string[], qty = 1) => {
    setDone(null);
    setLines((ls) => addLine(ls, { id: crypto.randomUUID(), productId: p.id, qty, options, note: "" }));
  };
  const pickProduct = (p: MenuProduct) => (needsChoice(p) ? setChoosing({ product: p }) : add(p, defaultOptions(p)));
  const update = (id: string, patch: Partial<CartLine>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));
  const repeatLast = () => {
    if (!known) return;
    setDone(null);
    setLines(known.last_items.flatMap((i): CartLine[] => {
      const p = products.find((x) => x.id === i.product_id);
      return p ? [{ id: crypto.randomUUID(), productId: p.id, qty: i.qty, options: keepValid(p, i.options ?? []), note: i.note ?? "" }] : [];
    }));
  };
  const reset = () => {
    setPlate(""); setCarType(""); setCarColor(""); setPhone(""); setShowPhone(false); setCustomer(null);
    setLines([]); setPay(startPay(banks)); setDiscount(null); setCartOpen(false); setOrderId(crypto.randomUUID());
  };

  // الطلب يتحفظ على الجهاز الأول، وبعدين يترفع. لو مفيش نت يفضل محفوظ ويترفع لوحده بعدين (OfflineBar)
  const submit = () => {
    const incomplete = cart.find((l) => missingGroup(l.p, l.options));
    if (incomplete) return setChoosing({ product: incomplete.p, lineId: incomplete.id });
    start(async () => {
      setError(null);
      const first = cart[0]?.p.name ?? "طلب";
      const method = paying ? pay.methods[0] : "later";
      try {
        await queueOrder({
          id: orderId, slug, total: Number(exact(total)), count, createdAt: Date.now(),
          label: plate.trim() ? `${plate.trim()} · ${first}` : first,
          payload: {
            id: orderId, truckId, plate, carType, carColor, phone, note: "",
            paymentMethod: method, bankAccountId: method === "transfer" ? pay.bankId : null,
            // طريقة وحدة: السيرفر يحط الإجمالي بنفسه، فطلب بدون نت ما يترفض لو السعر تغيّر
            ...(paying && pay.split ? { parts: toParts(pay, total, () => crypto.randomUUID()) } : {}),
            ...(discount ? { discount: discount.d } : {}),
            deviceCreatedAt: new Date().toISOString(), menuAt, clientTotal: Number(exact(total)),
            items: cart.map((l) => ({ productId: l.productId, qty: l.qty, options: l.options, note: l.note })),
          },
        });
      } catch {
        setError("الجهاز ما قدر يحفظ الطلب. جرّب مرة ثانية");
        return;
      }
      const r = await sendQueued(orderId, navigator.onLine);
      if (r.kind === "rejected") {
        await takeBack(orderId);
        if (r.code === "shift_required") setNeedShift(true); // السلة زي ما هي، وبعد فتح الوردية الطلب يتبعت لوحده
        else { setError(r.error); router.refresh(); } // المنيو يمكن تغيّر (خلص، سعر، اختيار)
        return;
      }
      if (r.kind === "queued" && plate.trim()) {
        await rememberCustomer(slug, plate, {
          carType, carColor, phone, total: Number(exact(total)), paid: paying,
          items: cart.map((l) => ({ product_id: l.productId, name: l.p.name, qty: l.qty, sugar: null, note: l.note || null, options: l.options })),
        }).catch(() => {});
      }
      setDone(r.kind === "sent" ? { number: r.number, total: money(r.total ?? 0) } : { total: sar(total), queued: true });
      reset();
    });
  };

  return (
    <div className="grid grid-cols-1 gap-4 pb-32">
      {needShift ? <StartShiftSheet slug={slug} truckId={truckId} onClose={() => setNeedShift(false)} onOpened={() => { setNeedShift(false); submit(); }} /> : null}
      {choosing ? (
        <OptionsSheet key={choosing.lineId ?? choosing.product.id} product={choosing.product} onClose={() => setChoosing(null)}
          {...(choosing.lineId ? { initial: cart.find((l) => l.id === choosing.lineId)?.options, qty: cart.find((l) => l.id === choosing.lineId)?.qty, submitLabel: "تم" } : {})}
          onDone={(options, qty) => { if (choosing.lineId) update(choosing.lineId, { options, qty }); else add(choosing.product, options, qty); setChoosing(null); }} />
      ) : null}
      {discountOpen ? (
        <DiscountSheet slug={slug} orderId={orderId} subtotal={subtotal} rules={rules} submitLabel="طبّق الخصم" onClose={() => setDiscountOpen(false)}
          onApply={(d, approvedMax) => { setDiscount({ d, approvedMax }); setDiscountOpen(false); }} />
      ) : null}
      <AnimatePresence>
        {done ? (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status"
            className={cn("flex items-center gap-3 rounded-2xl p-4", done.queued ? "bg-warn-bg text-warn" : "bg-good-bg text-good")}>
            {done.queued ? <CloudOff className="size-6 shrink-0" /> : <Check className="size-6 shrink-0" />}
            {done.queued ? (
              <p className="flex-1 font-semibold">الطلب انحفظ على الجهاز · <span className="num">{done.total}</span> ر.س<br />
                <span className="text-sm font-normal">يوصل المطبخ أول ما يرجع النت. قول لهم عليه الحين.</span></p>
            ) : (
              <p className="flex-1 font-semibold">طلب <span className="num">#{done.number}</span> وصل المطبخ · <span className="num">{done.total}</span> ر.س</p>
            )}
            <Button type="button" size="icon" variant="ghost" aria-label="إخفاء" className="-my-2" onClick={() => setDone(null)}><X /></Button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* السيارة */}
      <section className="grid gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4">
        <Input dir="auto" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="اللوحة (اختياري)" aria-label="اللوحة"
          className="h-14 text-center font-display text-2xl font-bold tracking-wider" autoCapitalize="characters" />
        {known ? (
          <div className="flex items-center gap-3 rounded-xl bg-sky-50 p-3">
            <History className="size-5 shrink-0 text-sky-700" />
            <p className="flex-1 text-sm text-ink-2">
              عميل قديم · <b className="num">{known.orders_count}</b> طلب · دفع <b className="num">{money(Number(known.total_paid))}</b> ر.س
              {known.phone_hint ? <> · جواله ينتهي بـ <b className="num">{known.phone_hint}</b></> : null}
            </p>
            {known.last_items.length ? (
              <Button size="sm" variant="secondary" onClick={repeatLast}><RotateCcw className="size-4" /> كرّر آخر طلب</Button>
            ) : null}
          </div>
        ) : null}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="radiogroup" aria-label="نوع السيارة">
          {CAR_TYPES.map((t) => (
            <Choice key={t} on={carType === t} onClick={() => setCarType(carType === t ? "" : t)}>{t}</Choice>
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="لون السيارة">
          {CAR_COLORS.map((c) => (
            <button key={c.name} type="button" role="radio" aria-checked={carColor === c.name} aria-label={c.name} title={c.name}
              onClick={() => setCarColor(carColor === c.name ? "" : c.name)}
              className={cn("grid size-11 place-items-center rounded-full border-2 transition", carColor === c.name ? "scale-110 border-sky-600 ring-3 ring-sky-200" : "border-line")}
              style={{ background: c.hex }}>
              {carColor === c.name ? <Check className={cn("size-5", c.dark ? "text-white" : "text-ink")} /> : null}
            </button>
          ))}
        </div>
        {showPhone ? (
          <Input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ""))} placeholder="05xxxxxxxx" aria-label="الجوال" />
        ) : (
          <button type="button" onClick={() => setShowPhone(true)} className="min-h-11 justify-self-start text-sm font-semibold text-sky-700">+ جوال العميل</button>
        )}
      </section>

      <ProductGrid slug={slug} categories={categories} products={products} onPick={pickProduct}
        count={(id) => cart.reduce((n, l) => (l.productId === id ? n + l.qty : n), 0)} />

      {/* السلة */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-background/95 backdrop-blur">
        <div className="mx-auto max-w-xl px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
          {cartOpen && count ? (
            <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="grid max-h-[62dvh] gap-3 overflow-y-auto overscroll-contain pb-3">
              {cart.map((l) => (
                <CartRow key={l.id} l={l} onUpdate={(patch) => update(l.id, patch)} onEdit={() => setChoosing({ product: l.p, lineId: l.id })} />
              ))}
              <section className="grid gap-3 rounded-2xl bg-card p-3 ring-1 ring-line/70">
                {discount ? (
                  <div className="grid gap-1">
                    <p className="flex items-baseline justify-between text-sm text-ink-2"><span>المجموع</span><span className="num">{sar(subtotal)}</span></p>
                    <div className="flex items-center gap-2 font-semibold text-good">
                      <span className="min-w-0 flex-1 truncate">خصم · {discount.d.reason}</span><span className="num" dir="ltr">−{sar(off)}</span>
                      <Button type="button" size="icon" variant="ghost" aria-label="شيل الخصم" onClick={() => setDiscount(null)}><X className="text-ink-3" /></Button>
                    </div>
                  </div>
                ) : (
                  <Button type="button" variant="ghost" className="justify-self-start px-2 text-sm text-sky-700" onClick={() => setDiscountOpen(true)}><BadgePercent /> أضف خصم</Button>
                )}
                {free ? <Notice tone="good" icon={Check}>الطلب مجاني، ما فيه شي تقبضه.</Notice> : <PayFields total={Math.max(0, total)} pay={pay} onChange={setPay} banks={banks} later />}
              </section>
            </motion.div>
          ) : null}
          {error || (count && blocked) ? <Notice tone="bad" icon={CircleAlert} role="alert" className="mb-2">{error ?? blocked}</Notice> : null}
          <div className="flex gap-2">
            <button type="button" disabled={!count} onClick={() => setCartOpen((v) => !v)} aria-expanded={cartOpen}
              className="flex h-14 min-w-0 flex-1 items-center gap-2 rounded-[14px] border border-line bg-card px-3 text-start disabled:opacity-60">
              <span className="num grid size-8 shrink-0 place-items-center rounded-full bg-sky-100 font-bold text-sky-800">{count}</span>
              {count ? (
                <span className="min-w-0 flex-1 leading-tight"><span className="block text-xs text-ink-3">السلة والدفع</span>
                  <span className="font-display text-lg font-bold"><span className="num">{sar(Math.max(0, total))}</span> <small className="text-xs font-normal text-ink-3">ر.س</small></span></span>
              ) : <span className="min-w-0 flex-1 truncate font-semibold">اضغط على منتج</span>}
              <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-ink-3 transition-transform", !cartOpen && "rotate-180")} />
            </button>
            <Button size="xl" variant="sun" className="px-5" disabled={!count || pending || Boolean(blocked) || (paying && !parts)} onClick={submit}>
              {pending ? <LoaderCircle className="animate-spin" /> : null}
              {paying ? "أرسل واندفع" : free ? "أرسل مجاني" : "أرسل"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CartRow({ l, onUpdate, onEdit }: { l: CartLine & { p: MenuProduct }; onUpdate: (p: Partial<CartLine>) => void; onEdit: () => void }) {
  const names = optionNames(l.p, l.options);
  const missing = missingGroup(l.p, l.options);
  return (
    <div className={cn("grid gap-2 rounded-2xl bg-card p-3 ring-1", l.p.soldOut || missing ? "ring-bad" : "ring-line/70")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-1">
          <p className="font-semibold">{l.p.name} {l.p.soldOut ? <span className="text-sm font-bold text-bad">خلص اليوم</span> : null}</p>
          {needsChoice(l.p) ? (
            <button type="button" onClick={onEdit} className="flex min-h-11 items-center gap-1.5 text-start text-sm font-semibold text-sky-700">
              <Pencil aria-hidden className="size-4 shrink-0" /> {missing ? <span className="text-bad">اختر {missing.name}</span> : names.length ? names.join("، ") : "عدّل الاختيارات"}
            </button>
          ) : null}
        </div>
        <div className="grid justify-items-end">
          <div className="flex items-center" dir="ltr">
            <Button size="icon" variant="outline" aria-label={l.qty === 1 ? `شيل ${l.p.name}` : "أقل"} onClick={() => onUpdate({ qty: l.qty - 1 })}>{l.qty === 1 ? <Trash2 className="text-bad" /> : <Minus />}</Button>
            <span className="num w-9 text-center font-display text-lg font-bold">{l.qty}</span>
            <Button size="icon" variant="outline" aria-label="أكثر" onClick={() => onUpdate({ qty: Math.min(99, l.qty + 1) })}><Plus /></Button>
          </div>
          <span className="pt-1 text-sm text-ink-3"><span className="num">{sar(unitHalalas(l.p, l.options) * l.qty)}</span> ر.س</span>
        </div>
      </div>
      {l.p.groups.filter((g) => !g.ask && g.options.length > 1).map((g) => <GroupChoices key={g.id} group={g} value={l.options} label={false} onChange={(options) => onUpdate({ options })} />)}
      <Input value={l.note} onChange={(e) => onUpdate({ note: e.target.value.slice(0, 80) })} placeholder="ملاحظة للمطبخ (اختياري)" className="text-sm" aria-label={`ملاحظة ${l.p.name}`} />
    </div>
  );
}
