"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { BadgePercent, Car, Check, ChevronDown, CloudOff, History, LoaderCircle, MessageSquareText, Minus, Pencil, Plus, RotateCcw, ShoppingBag, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Choice, Notice, listCard } from "@/components/kit";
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
import { ErrorNote } from "@/components/error-note";

// شاشة الطلب: السيارة فوق، المنتجات في النص، والسلة تحت (على التابلت والكمبيوتر جنب المنتجات). الهدف: طلب كامل في أقل من 10 ثواني.
// training: نفس الشاشة من غير أي نداء للسيرفر ولا سطر في طابور الجهاز
export function OrderScreen({ training = false, slug, truckId, menuAt, categories, products, banks, rules }: {
  training?: boolean; slug: string; truckId: string; menuAt: string; categories: MenuCategory[]; products: MenuProduct[]; banks: BankAccount[]; rules: DiscountRules;
}) {
  const router = useRouter();
  const [plate, setPlate] = useState("");
  const [carType, setCarType] = useState("");
  const [carColor, setCarColor] = useState("");
  const [phone, setPhone] = useState("");
  const [showPhone, setShowPhone] = useState(false);
  const [carOpen, setCarOpen] = useState(false);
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
    if (training || clean.length < 3) return;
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
  }, [plate, slug, training]);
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
    setPlate(""); setCarType(""); setCarColor(""); setPhone(""); setShowPhone(false); setCarOpen(false); setCustomer(null);
    setLines([]); setPay(startPay(banks)); setDiscount(null); setCartOpen(false); setOrderId(crypto.randomUUID());
  };

  // الطلب يتحفظ على الجهاز الأول، وبعدين يترفع. لو مفيش نت يفضل محفوظ ويترفع لوحده بعدين (OfflineBar)
  const submit = () => {
    const incomplete = cart.find((l) => missingGroup(l.p, l.options));
    if (incomplete) return setChoosing({ product: incomplete.p, lineId: incomplete.id });
    if (training) { setDone({ total: sar(total) }); reset(); return; }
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

  const hex = CAR_COLORS.find((c) => c.name === carColor)?.hex;
  return (
    <div className="grid grid-cols-1 items-start gap-4 pb-32 md:grid-cols-[minmax(0,1fr)_20rem] md:grid-rows-[auto_auto_1fr] md:gap-x-6 md:pb-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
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
            className={cn("flex items-center gap-3 rounded-2xl p-4 md:col-start-1", done.queued ? "bg-warn-bg text-warn" : "bg-good-bg text-good")}>
            {done.queued ? <CloudOff className="size-6 shrink-0" /> : <Check className="size-6 shrink-0" />}
            {training ? (
              <p className="flex-1 font-semibold">ممتاز! كذا يوصل الطلب للمطبخ · <span className="num">{done.total}</span> ر.س<br /><span className="text-sm font-normal">تدريب، ما انحفظ ولا انحسب. جرّب مرة ثانية.</span></p>
            ) : done.queued ? (
              <p className="flex-1 font-semibold">الطلب انحفظ على الجهاز · <span className="num">{done.total}</span> ر.س<br />
                <span className="text-sm font-normal">يوصل المطبخ أول ما يرجع النت. قول لهم عليه الحين.</span></p>
            ) : (
              <p className="flex-1 font-semibold">طلب <span className="num">#{done.number}</span> وصل المطبخ · <span className="num">{done.total}</span> ر.س</p>
            )}
            <Button type="button" size="icon" variant="ghost" aria-label="إخفاء" className="-my-2" onClick={() => setDone(null)}><X /></Button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* السيارة: سطر واحد، والنوع واللون والجوال يفتحون عند الحاجة */}
      <section aria-label="السيارة" className="grid grid-cols-1 gap-3 rounded-[var(--radius-card)] bg-card p-2.5 shadow-[var(--shadow-card)] ring-1 ring-line/70 md:col-start-1">
        <div className="flex gap-2">
          <Input dir="auto" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="اللوحة (اختياري)" aria-label="اللوحة"
            className="h-12 min-w-0 flex-1 text-center font-display text-xl font-bold tracking-wider placeholder:text-base placeholder:font-semibold placeholder:tracking-normal" autoCapitalize="characters" />
          <button type="button" aria-expanded={carOpen} onClick={() => setCarOpen(!carOpen)}
            className={cn("flex h-12 max-w-[48%] shrink-0 items-center gap-2 rounded-[14px] border-2 px-3 text-sm font-semibold transition-colors", carType || carColor ? "border-sky-200 bg-sky-50 text-sky-800" : "border-line text-ink-2")}>
            {hex ? <span aria-hidden className="size-5 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: hex }} /> : <Car aria-hidden className="size-5 shrink-0" />}
            <span className="truncate">{carType || carColor || "نوع السيارة"}{carType && carColor ? <span className="sr-only"> {carColor}</span> : null}</span>
            <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform", carOpen && "rotate-180")} />
          </button>
        </div>
        {known ? (
          <div className="flex items-center gap-3 rounded-xl bg-sky-50 py-1.5 ps-3 pe-1.5">
            <History aria-hidden className="size-5 shrink-0 text-sky-700" />
            <p className="min-w-0 flex-1 text-sm leading-snug text-ink-2">
              <span className="block font-semibold text-ink">عميل قديم · <b className="num">{known.orders_count}</b> طلب</span>
              <span className="block text-xs">دفع <b className="num">{money(Number(known.total_paid))}</b> ر.س{known.phone_hint ? <> · جواله آخره <b className="num">{known.phone_hint}</b></> : null}</span>
            </p>
            {known.last_items.length ? (
              <Button size="sm" variant="secondary" onClick={repeatLast}><RotateCcw className="size-4" /> كرّر آخر طلب</Button>
            ) : null}
          </div>
        ) : null}
        {carOpen ? (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="grid grid-cols-1 gap-3 px-1 pb-1">
            <div className="-mx-3.5 flex gap-2 overflow-x-auto px-3.5 [scrollbar-width:none] md:flex-wrap" role="radiogroup" aria-label="نوع السيارة">
              {CAR_TYPES.map((t) => (
                <Choice key={t} on={carType === t} onClick={() => { setCarType(carType === t ? "" : t); if (carType !== t && carColor && !showPhone) setCarOpen(false); }}>{t}</Choice>
              ))}
            </div>
            <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="لون السيارة">
              {CAR_COLORS.map((c) => (
                <button key={c.name} type="button" role="radio" aria-checked={carColor === c.name} aria-label={c.name} title={c.name}
                  onClick={() => { setCarColor(carColor === c.name ? "" : c.name); if (carColor !== c.name && carType && !showPhone) setCarOpen(false); }}
                  className={cn("grid size-12 place-items-center rounded-full border-2 transition", carColor === c.name ? "scale-105 border-sky-600 ring-3 ring-sky-200" : "border-line")}
                  style={{ background: c.hex }}>
                  {carColor === c.name ? <Check className={cn("size-5", c.dark ? "text-white" : "text-ink")} /> : null}
                </button>
              ))}
            </div>
            {showPhone ? (
              <Input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ""))} placeholder="05xxxxxxxx" aria-label="الجوال" />
            ) : (
              <button type="button" onClick={() => setShowPhone(true)} className="min-h-12 justify-self-start rounded-lg pe-3 text-sm font-semibold text-sky-700">+ جوال العميل</button>
            )}
          </motion.div>
        ) : null}
      </section>

      <div className="md:col-start-1">
        <ProductGrid slug={training ? null : slug} categories={categories} products={products} onPick={pickProduct}
          count={(id) => cart.reduce((n, l) => (l.productId === id ? n + l.qty : n), 0)} />
      </div>

      {/* السلة: شريط تحت على الجوال، وعمود ثابت جنب المنتجات من التابلت وفوق */}
      <section aria-label="السلة" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-background/95 backdrop-blur md:sticky md:inset-auto md:top-20 md:z-0 md:col-start-2 md:row-span-3 md:row-start-1 md:self-start md:rounded-[var(--radius-card)] md:border-0 md:bg-card md:shadow-[var(--shadow-card)] md:ring-1 md:ring-line/70 md:backdrop-blur-none">
        <div className="mx-auto flex max-w-xl flex-col px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] md:max-h-[calc(100dvh-13.5rem)] md:min-h-80 md:p-4">
          <h2 className="hidden items-center gap-2 pb-3 font-display text-xl font-bold md:flex">السلة {count ? <span className="num grid h-7 min-w-7 place-items-center rounded-full bg-sky-100 px-2 text-base text-sky-800">{count}</span> : null}</h2>
          {count ? (
            <div className={cn("-mx-4 max-h-[62dvh] min-h-0 auto-rows-max grid-cols-1 content-start gap-3 overflow-y-auto overscroll-contain px-4 pt-px pb-3 md:max-h-none md:flex-1", cartOpen ? "grid" : "hidden md:grid")}>
              <ul className={cn(listCard, "shadow-none")}>
                {cart.map((l) => (
                  <CartRow key={l.id} l={l} onUpdate={(patch) => update(l.id, patch)} onEdit={() => setChoosing({ product: l.p, lineId: l.id })} />
                ))}
              </ul>
              {discount ? (
                <div className="grid gap-0.5 px-1">
                  <p className="flex items-baseline justify-between text-sm text-ink-2"><span>المجموع</span><span className="num">{sar(subtotal)}</span></p>
                  <div className="flex items-center gap-2 font-semibold text-good">
                    <span className="min-w-0 flex-1 truncate">خصم · {discount.d.reason}</span>
                    <Button type="button" size="icon" variant="ghost" aria-label="شيل الخصم" onClick={() => setDiscount(null)}><X className="text-ink-3" /></Button>
                    <span className="num" dir="ltr">−{sar(off)}</span>
                  </div>
                </div>
              ) : null}
              {free ? <Notice tone="good" icon={Check}>الطلب مجاني، ما فيه شي تقبضه.</Notice> : (
                <PayFields total={Math.max(0, total)} pay={pay} onChange={setPay} banks={banks} later
                  extra={discount ? null : <Button type="button" variant="ghost" className="px-3 text-sm text-sky-700" onClick={() => setDiscountOpen(true)}><BadgePercent /> أضف خصم</Button>} />
              )}
            </div>
          ) : (
            <div className="hidden flex-1 place-content-center justify-items-center gap-2 rounded-2xl border-2 border-dashed border-line p-6 text-center md:mb-4 md:grid">
              <ShoppingBag aria-hidden className="size-9 text-sky-700" strokeWidth={1.7} />
              <p className="font-semibold text-ink-2">اضغط على منتج ويطلع هنا</p>
            </div>
          )}
          {error || (count && blocked) ? <ErrorNote text={(error ?? blocked)!} className="mb-2" /> : null}
          <div className="flex gap-2 md:flex-col md:gap-3">
            <p className="hidden items-baseline justify-between border-t border-line pt-3 md:flex"><span className="font-semibold text-ink-2">الإجمالي</span>
              <span className="font-display text-3xl font-bold"><span className="num">{sar(Math.max(0, total))}</span> <small className="text-base font-normal text-ink-3">ر.س</small></span></p>
            <button type="button" disabled={!count} onClick={() => setCartOpen((v) => !v)} aria-expanded={cartOpen}
              className="flex h-14 min-w-0 flex-1 items-center gap-2 rounded-[14px] border border-line bg-card px-3 text-start disabled:opacity-60 md:hidden">
              <motion.span key={count} initial={{ scale: 0.7 }} animate={{ scale: 1 }} className="num grid size-8 shrink-0 place-items-center rounded-full bg-sky-100 font-bold text-sky-800">{count}</motion.span>
              {count ? (
                <span className="min-w-0 flex-1 leading-tight"><span className="block text-xs text-ink-3">السلة والدفع</span>
                  <span className="font-display text-lg font-bold"><span className="num">{sar(Math.max(0, total))}</span> <small className="text-xs font-normal text-ink-3">ر.س</small></span></span>
              ) : <span className="min-w-0 flex-1 truncate font-semibold">اضغط على منتج</span>}
              <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-ink-3 transition-transform", !cartOpen && "rotate-180")} />
            </button>
            <Button size="xl" variant="sun" className="px-5 md:w-full" disabled={!count || pending || Boolean(blocked) || (paying && !parts)} onClick={submit}>
              {pending ? <LoaderCircle className="animate-spin" /> : null}
              {paying ? "أرسل واندفع" : free ? "أرسل مجاني" : "أرسل"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function CartRow({ l, onUpdate, onEdit }: { l: CartLine & { p: MenuProduct }; onUpdate: (p: Partial<CartLine>) => void; onEdit: () => void }) {
  const [noteOpen, setNoteOpen] = useState(false);
  const names = optionNames(l.p, l.options);
  const missing = missingGroup(l.p, l.options);
  return (
    <li className={cn("grid grid-cols-1 gap-1 p-3", (l.p.soldOut || missing) && "bg-bad-bg/60")}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">{l.p.name} {l.p.soldOut ? <span className="text-sm font-bold text-bad">خلص اليوم</span> : null}</p>
          <p className="text-sm text-ink-3"><span className="num">{sar(unitHalalas(l.p, l.options) * l.qty)}</span> ر.س</p>
        </div>
        <div className="flex shrink-0 items-center" dir="ltr">
          <Button size="icon" variant="outline" aria-label={l.qty === 1 ? `شيل ${l.p.name}` : "أقل"} onClick={() => onUpdate({ qty: l.qty - 1 })}>{l.qty === 1 ? <Trash2 className="text-bad" /> : <Minus />}</Button>
          <span className="num w-9 text-center font-display text-lg font-bold">{l.qty}</span>
          <Button size="icon" variant="outline" aria-label="أكثر" onClick={() => onUpdate({ qty: Math.min(99, l.qty + 1) })}><Plus /></Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5 empty:hidden">
        {needsChoice(l.p) ? (
          <button type="button" onClick={onEdit} className="flex min-h-12 min-w-0 items-center gap-1.5 text-start text-sm font-semibold text-sky-700">
            <Pencil aria-hidden className="size-4 shrink-0" /> {missing ? <span className="text-bad">اختر {missing.name}</span> : names.length ? names.join("، ") : "عدّل الاختيارات"}
          </button>
        ) : null}
        {!noteOpen && !l.note ? (
          <button type="button" onClick={() => setNoteOpen(true)} aria-label={`ملاحظة على ${l.p.name}`} className="flex min-h-12 items-center gap-1.5 text-sm font-semibold text-ink-3"><MessageSquareText aria-hidden className="size-4" /> ملاحظة</button>
        ) : null}
      </div>
      {l.p.groups.filter((g) => !g.ask && g.options.length > 1).map((g) => <GroupChoices key={g.id} group={g} value={l.options} label={false} onChange={(options) => onUpdate({ options })} />)}
      {noteOpen || l.note ? (
        <Input value={l.note} autoFocus={noteOpen} onChange={(e) => onUpdate({ note: e.target.value.slice(0, 80) })} onBlur={() => setNoteOpen(false)} placeholder="ملاحظة للمطبخ (اختياري)" className="mt-1 text-sm" aria-label={`ملاحظة ${l.p.name}`} />
      ) : null}
    </li>
  );
}
