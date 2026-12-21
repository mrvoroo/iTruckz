"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, CloudOff, History, LoaderCircle, Minus, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lookupCustomer, type CustomerInfo } from "@/app/t/[slug]/order-actions";
import { StartShiftSheet } from "@/components/accounts/start-shift";
import { queueOrder, sendQueued, takeBack, localCustomer, rememberCustomer } from "@/lib/offline/sync";
import type { PaymentMethod, Sugar } from "@/lib/validation";
import { CAR_TYPES, CAR_COLORS, SUGAR_LABEL, PAYMENT_LABEL, money } from "./labels";

export type MenuProduct = { id: string; name: string; price: number; hasSugar: boolean; categoryId: string | null };
export type BankAccount = { id: string; label: string; isDefault: boolean };
type Line = { productId: string; qty: number; sugar: Sugar | null; note: string };

// شاشة الطلب: السيارة فوق، المنتجات في النص، والسلة تحت. الهدف: طلب كامل في أقل من 10 ثواني.
export function OrderScreen({ slug, truckId, menuAt, categories, products, banks }: {
  slug: string; truckId: string; menuAt: string; categories: { id: string; name: string }[]; products: MenuProduct[]; banks: BankAccount[];
}) {
  const [plate, setPlate] = useState("");
  const [carType, setCarType] = useState("");
  const [carColor, setCarColor] = useState("");
  const [phone, setPhone] = useState("");
  const [showPhone, setShowPhone] = useState(false);
  const [customer, setCustomer] = useState<{ plate: string; info: CustomerInfo | null } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [tab, setTab] = useState<string>(categories[0]?.id ?? "all");
  const [cartOpen, setCartOpen] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("later");
  const [bankId, setBankId] = useState<string | null>(banks.find((b) => b.isDefault)?.id ?? banks[0]?.id ?? null);
  // رقم الطلب يتعمل أول ما يدوس «أرسل»، ويفضل نفسه لو جرّب تاني بعد خطأ (فما يتكررش)
  const [orderId, setOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ number?: number; total?: number; queued?: boolean } | null>(null);
  const [needShift, setNeedShift] = useState(false);
  const [pending, start] = useTransition();

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * (byId.get(l.productId)?.price ?? 0), 0);
  const shown = tab === "all" ? products : products.filter((p) => (p.categoryId ?? "none") === tab);
  const tabs = [...categories, ...(products.some((p) => !p.categoryId) ? [{ id: "none", name: "غيره" }] : [])];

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

  const add = (p: MenuProduct) => {
    setDone(null);
    setLines((ls) => {
      const i = ls.findIndex((l) => l.productId === p.id);
      if (i >= 0) return ls.map((l, k) => (k === i ? { ...l, qty: Math.min(99, l.qty + 1) } : l));
      return [...ls, { productId: p.id, qty: 1, sugar: p.hasSugar ? "normal" : null, note: "" }];
    });
  };
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));
  const repeatLast = () => {
    if (!known) return;
    setLines(known.last_items.filter((i) => byId.has(i.product_id)).map((i) => ({
      productId: i.product_id, qty: i.qty, sugar: (byId.get(i.product_id)?.hasSugar ? ((i.sugar as Sugar) ?? "normal") : null), note: i.note ?? "",
    })));
  };
  const reset = () => {
    setPlate(""); setCarType(""); setCarColor(""); setPhone(""); setShowPhone(false); setCustomer(null);
    setLines([]); setMethod("later"); setCartOpen(false); setOrderId(null);
  };

  // الطلب يتحفظ على الجهاز الأول، وبعدين يترفع. لو مفيش نت يفضل محفوظ ويترفع لوحده بعدين (OfflineBar)
  const submit = () =>
    start(async () => {
      setError(null);
      const id = orderId ?? crypto.randomUUID();
      setOrderId(id);
      const items = lines.map((l) => ({ productId: l.productId, qty: l.qty, sugar: l.sugar, note: l.note }));
      const first = byId.get(lines[0]?.productId ?? "")?.name ?? "طلب";
      try {
        await queueOrder({
          id, slug, total, count, createdAt: Date.now(),
          label: plate.trim() ? `${plate.trim()} · ${first}` : first,
          payload: {
            id, truckId, plate, carType, carColor, phone, note: "",
            paymentMethod: method, bankAccountId: method === "transfer" ? bankId : null,
            deviceCreatedAt: new Date().toISOString(), menuAt, clientTotal: Math.round(total * 100) / 100, items,
          },
        });
      } catch {
        setError("الجهاز مش قادر يحفظ الطلب. جرّب تاني");
        return;
      }
      const r = await sendQueued(id, navigator.onLine);
      if (r.kind === "rejected") {
        await takeBack(id);
        if (r.code === "shift_required") setNeedShift(true); // السلة زي ما هي، وبعد فتح الوردية الطلب يتبعت لوحده
        else setError(r.error);
        return;
      }
      if (r.kind === "queued" && plate.trim()) {
        await rememberCustomer(slug, plate, {
          carType, carColor, phone, total, paid: method !== "later",
          items: lines.map((l) => ({ product_id: l.productId, name: byId.get(l.productId)?.name ?? "", qty: l.qty, sugar: l.sugar, note: l.note || null })),
        }).catch(() => {});
      }
      setDone(r.kind === "sent" ? { number: r.number, total: r.total } : { total, queued: true });
      reset();
    });

  return (
    <div className="grid gap-4 pb-32">
      {needShift ? <StartShiftSheet slug={slug} truckId={truckId} onClose={() => setNeedShift(false)} onOpened={() => { setNeedShift(false); submit(); }} /> : null}
      <AnimatePresence>
        {done ? (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status"
            className={cn("flex items-center gap-3 rounded-2xl p-4", done.queued ? "bg-amber-100 text-amber-900" : "bg-good-bg text-good")}>
            {done.queued ? <CloudOff className="size-6 shrink-0" /> : <Check className="size-6 shrink-0" />}
            {done.queued ? (
              <p className="flex-1 font-semibold">الطلب اتحفظ على الجهاز · <span className="num">{money(done.total ?? 0)}</span> ر.س<br />
                <span className="text-sm font-normal">هيتبعت للمطبخ أول ما النت يرجع. قول للمطبخ دلوقتي.</span></p>
            ) : (
              <p className="flex-1 font-semibold">طلب <span className="num">#{done.number}</span> اتبعت للمطبخ · <span className="num">{money(done.total ?? 0)}</span> ر.س</p>
            )}
            <button type="button" aria-label="إخفاء" onClick={() => setDone(null)}><X className="size-5" /></button>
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
              <Button size="sm" variant="secondary" className="h-9 rounded-lg px-3" onClick={repeatLast}><RotateCcw className="size-4" /> كرّر آخر طلب</Button>
            ) : null}
          </div>
        ) : null}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="radiogroup" aria-label="نوع السيارة">
          {CAR_TYPES.map((t) => (
            <Chip key={t} on={carType === t} onClick={() => setCarType(carType === t ? "" : t)}>{t}</Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="لون السيارة">
          {CAR_COLORS.map((c) => (
            <button key={c.name} type="button" role="radio" aria-checked={carColor === c.name} aria-label={c.name} title={c.name}
              onClick={() => setCarColor(carColor === c.name ? "" : c.name)}
              className={cn("grid size-10 place-items-center rounded-full border-2 transition", carColor === c.name ? "scale-110 border-sky-600 ring-3 ring-sky-200" : "border-line")}
              style={{ background: c.hex }}>
              {carColor === c.name ? <Check className={cn("size-5", c.dark ? "text-white" : "text-ink")} /> : null}
            </button>
          ))}
        </div>
        {showPhone ? (
          <Input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ""))} placeholder="05xxxxxxxx" aria-label="الجوال" />
        ) : (
          <button type="button" onClick={() => setShowPhone(true)} className="justify-self-start text-sm font-semibold text-sky-700">+ جوال العميل</button>
        )}
      </section>

      {/* المنتجات */}
      {tabs.length > 1 ? (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]" role="tablist">
          {tabs.map((c) => (
            <Chip key={c.id} on={tab === c.id} onClick={() => setTab(c.id)} role="tab">{c.name}</Chip>
          ))}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map((p) => {
          const q = lines.find((l) => l.productId === p.id)?.qty ?? 0;
          return (
            <motion.button key={p.id} type="button" whileTap={{ scale: 0.95 }} onClick={() => add(p)}
              className={cn("relative flex min-h-24 flex-col justify-between rounded-2xl border-2 bg-card p-3 text-start shadow-[var(--shadow-card)] transition-colors",
                q ? "border-sky-500 bg-sky-50" : "border-transparent")}>
              <span className="pe-6 font-semibold leading-snug">{p.name}</span>
              <span className="num font-display text-lg font-bold text-sky-800">{money(p.price)} <small className="text-xs font-normal text-ink-3">ر.س</small></span>
              {q ? (
                <motion.span key={q} initial={{ scale: 0.6 }} animate={{ scale: 1 }}
                  className="num absolute -top-2 -left-2 grid size-8 place-items-center rounded-full bg-sky-700 font-bold text-white shadow">{q}</motion.span>
              ) : null}
            </motion.button>
          );
        })}
      </div>
      {products.length === 0 ? <p className="rounded-2xl bg-sky-50 p-4 text-center text-ink-2">المنيو فاضي. المالك يضيف المنتجات من «المنيو».</p> : null}

      {/* السلة */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-background/95 backdrop-blur">
        <div className="mx-auto max-w-xl px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
          <AnimatePresence initial={false}>
            {cartOpen && count ? (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="grid max-h-[55dvh] gap-3 overflow-y-auto pb-3">
                  {lines.map((l, i) => {
                    const p = byId.get(l.productId);
                    if (!p) return null;
                    return (
                      <div key={l.productId} className="grid gap-2 rounded-2xl bg-card p-3 shadow-[var(--shadow-card)]">
                        <div className="flex items-center gap-2">
                          <span className="flex-1 font-semibold">{p.name}</span>
                          <span className="num text-sm text-ink-3">{money(p.price * l.qty)}</span>
                          <div className="flex items-center gap-1" dir="ltr">
                            <Button size="icon" variant="outline" className="size-10" aria-label="أقل" onClick={() => update(i, { qty: l.qty - 1 })}>
                              {l.qty === 1 ? <Trash2 className="text-bad" /> : <Minus />}
                            </Button>
                            <span className="num w-8 text-center font-display text-lg font-bold">{l.qty}</span>
                            <Button size="icon" variant="outline" className="size-10" aria-label="أكتر" onClick={() => update(i, { qty: Math.min(99, l.qty + 1) })}><Plus /></Button>
                          </div>
                        </div>
                        {p.hasSugar ? (
                          <div className="flex gap-1.5" role="radiogroup" aria-label="السكر">
                            {(Object.keys(SUGAR_LABEL) as Sugar[]).map((s) => (
                              <Chip key={s} small on={l.sugar === s} onClick={() => update(i, { sugar: s })}>{SUGAR_LABEL[s]}</Chip>
                            ))}
                          </div>
                        ) : null}
                        <Input value={l.note} onChange={(e) => update(i, { note: e.target.value.slice(0, 80) })} placeholder="ملاحظة للمطبخ (اختياري)" className="h-10 text-sm" aria-label={`ملاحظة ${p.name}`} />
                      </div>
                    );
                  })}
                  <div className="grid gap-2">
                    <p className="text-sm font-semibold text-ink-2">الدفع</p>
                    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="الدفع">
                      {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((k) => (
                        <Chip key={k} on={method === k} onClick={() => setMethod(k)} block>{PAYMENT_LABEL[k]}</Chip>
                      ))}
                    </div>
                    {method === "transfer" ? (
                      banks.length ? (
                        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="الحساب">
                          {banks.map((b) => <Chip key={b.id} small on={bankId === b.id} onClick={() => setBankId(b.id)}>{b.label}</Chip>)}
                        </div>
                      ) : <p className="text-sm text-bad">مفيش حسابات بنكية. المالك يضيفها من «الحسابات البنكية».</p>
                    ) : null}
                  </div>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
          {error ? <p role="alert" className="pb-2 text-sm font-semibold text-bad">{error}</p> : null}
          <div className="flex gap-2">
            <button type="button" disabled={!count} onClick={() => setCartOpen((v) => !v)} aria-expanded={cartOpen}
              className="flex h-14 flex-1 items-center gap-2 rounded-xl border border-line bg-card px-4 text-start disabled:opacity-50">
              <span className="num grid size-8 place-items-center rounded-full bg-sky-100 font-bold text-sky-800">{count}</span>
              <span className="flex-1 font-semibold">{count ? "السلة" : "دوس على منتج"}</span>
              <span className="num font-display text-lg font-bold">{money(total)}</span>
              <ChevronDown className={cn("size-5 text-ink-3 transition", cartOpen && "rotate-180")} />
            </button>
            <Button size="xl" className="h-14 px-5" disabled={!count || pending || (method === "transfer" && !bankId)} onClick={submit}>
              {pending ? <LoaderCircle className="animate-spin" /> : null}
              {method === "later" ? "أرسل" : "أرسل واتدفع"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Chip({ on, onClick, children, small, block, role = "radio" }: { on: boolean; onClick: () => void; children: React.ReactNode; small?: boolean; block?: boolean; role?: "radio" | "tab" }) {
  return (
    <button type="button" role={role} aria-checked={role === "radio" ? on : undefined} aria-selected={role === "tab" ? on : undefined} onClick={onClick}
      className={cn("shrink-0 rounded-full border-2 font-semibold whitespace-nowrap transition-colors",
        small ? "h-9 px-3 text-sm" : "h-11 px-4", block && "px-0",
        on ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2")}>
      {children}
    </button>
  );
}
