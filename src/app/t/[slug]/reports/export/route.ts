import { reportCtx } from "@/lib/report-data";
import { dowOf, rangeLabel } from "@/lib/reports";
import { xlsx, type Cell, type Sheet } from "@/lib/xlsx";
import { EXPENSE_LABEL, PAYMENT_LABEL, STATUS_LABEL, riyadhTime } from "@/components/orders/labels";
import type { Behind, Cash, Customers, Menu, Profit, StaffRow, Trucks } from "@/components/reports/types";
import type { PaymentMethod } from "@/lib/validation";

const MAX = 5000; // حد report_orders
const CLASS: Record<string, string> = { star: "نجم", thin: "يبيع ومكسبه قليل", hidden: "مكسبه حلو ومحد يطلبه", dog: "فكّر تشيله", no_cost: "سجّل تكلفته", new: "جديد", early: "بدري نحكم" };

// كل التقارير في ملف إكسل واحد. الأرقام أرقام، والنص متأمّن من المعادلات (src/lib/xlsx.ts)
export async function GET(req: Request, { params }: RouteContext<"/t/[slug]/reports/export">) {
  const { slug } = await params;
  const ctx = await reportCtx(slug, Object.fromEntries(new URL(req.url).searchParams)); // مدير بس
  const range = { p_from: ctx.range.from, p_to: ctx.range.to };
  const [p, c, s, m, k, t, o] = await Promise.all([
    ctx.rpc<Profit>("profit_report"), ctx.rpc<Cash>("cash_flow_report"), ctx.rpc<{ staff: StaffRow[] }>("staff_report"), ctx.rpc<Menu>("menu_report"), ctx.rpc<Customers>("customers_report"),
    ctx.rpc<Trucks>("trucks_report", range), ctx.rpc<Behind>("report_orders", { ...range, p_truck: ctx.truck, p_filter: { metric: "orders" }, p_limit: MAX }),
  ]);
  if (!p || !c || !s || !m || !k || !t || !o) return new Response("ما قدرنا نجهّز الملف. جرّب مرة ثانية.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });

  const b = p.previous, line = (name: string, now: Cell, before: Cell): Cell[] => [name, now, before];
  const sheets: Sheet[] = [
    { name: "الملخص", widths: [30, 16, 22], rows: [
      [`${ctx.m.tenant.name} · ${rangeLabel(ctx.range)}`, "الفترة", `قبلها (${b.from} – ${b.to})`],
      line("المبيعات قبل الخصم", p.gross, b.gross), line("الخصومات", p.discounts, b.discounts), line("فلوس رجعت للعملاء", p.refunds, b.refunds), line("المبيعات", p.revenue, b.revenue),
      line("ضريبة القيمة المضافة", p.vat, b.vat), line("تكلفة البضاعة", p.cost, b.cost), line("الهدر", p.waste, b.waste), line("المصاريف", p.expenses, b.expenses), line("الصافي", p.net, b.net),
      line("عدد الطلبات", p.orders, b.orders), line("متوسط الطلب", p.avg_order, b.avg_order), line("ما اندفع للحين", p.unpaid, null), ...(p.stock_bought ? [line("بضاعة انشرت (ما انخصمت من الصافي)", p.stock_bought, b.stock_bought)] : []), [],
      ...(["cash", "card", "transfer"] as const).map((x): Cell[] => [PAYMENT_LABEL[x], p.by_method[x] ?? 0]), [],
      ...Object.entries(p.expenses_by).map(([x, v]): Cell[] => [`مصاريف: ${EXPENSE_LABEL[x] ?? x}`, v])] },
    { name: "كل يوم", rows: [["التاريخ", "اليوم", "الطلبات", "المبيعات", "الصافي"], ...p.days.map((d): Cell[] => [d.day, dowOf(d.day), d.orders, d.revenue, d.net])] },
    { name: "الكاش", rows: [["الحركة", "ر.س"], ["أول الفترة", c.opening], ["كاش بداية أول وردية", c.first_float], ["بيع كاش", c.sales], ["رجع للعملاء", c.refunds], ["تصحيح طريقة الدفع", c.corrections], ["انضاف للدرج", c.added],
      ["مصاريف من الدرج", c.expenses], ["استلمته الإدارة", c.handovers], ["بيع بين ورديتين", c.carried], ["فرق كاش البداية", c.opening_gaps], ["فروقات التقفيل", c.differences], ["حركة ما لها تفسير", c.unexplained], ["آخر الفترة", c.closing], [],
      ["كاش من غير وردية", c.outside], [], ...c.banks.map((x): Cell[] => [`تحويل: ${x.label}${x.account ? ` (${x.account})` : ""}`, x.total])] },
    { name: "الورديات", widths: [22, 22], rows: [["بدت", "تقفّلت", "العربة", "الموظف", "قفّلها", "المفروض", "المعدود", "الفرق", "الشبكة المسجّلة", "جهاز الشبكة", "فرق الشبكة"], ...c.shifts.map((x): Cell[] => [riyadhTime(x.opened_at), riyadhTime(x.closed_at), x.truck, x.staff, x.closed_by, x.expected, x.counted, x.difference, x.card, x.card_counted ?? "", x.card_difference ?? ""])] },
    { name: "الموظفين", rows: [["الاسم", "المبيعات", "الطلبات", "متوسط الطلب", "الورديات", "ورديات فيها عجز", "العجز", "الزيادة", "إلغاء", "قيمة الإلغاء", "مرتجع", "قيمة المرتجع", "الخصم", "غيّر طريقة الدفع", "شال أصناف"],
      ...s.staff.map((x): Cell[] => [x.name, x.sales, x.orders, x.avg_order, x.shifts, x.short_shifts, x.shortage, x.overage, x.cancelled, x.cancelled_total, x.refund_count, x.refunds, x.discounts, x.corrections, x.removed])] },
    { name: "الأصناف", rows: [["الصنف", "السعر", "الكمية", "المبيعات", "التكلفة", "الربح", "ربح الحبة", "نسبة الربح %", "الحكم"],
      ...m.products.map((x): Cell[] => [x.name, x.price, x.qty, x.revenue, x.cost, x.class === "no_cost" ? null : x.profit, x.class === "no_cost" ? null : x.unit_profit, x.class === "no_cost" ? null : x.margin_pct, CLASS[x.class]]),
      ...(m.other.revenue ? [["غير محدد", null, null, m.other.revenue, null, m.other.profit] as Cell[]] : []), [], ...m.options.map((x): Cell[] => [`إضافة: ${x.name}`, null, x.qty, x.revenue, null, x.profit])] },
    { name: "العربات", rows: [["العربة", "المبيعات", "الضريبة", "التكلفة", "الهدر", "مصاريفها", "نصيبها من العامة", "الصافي", "الطلبات", "متوسط الطلب", "في اليوم"],
      ...t.trucks.map((x): Cell[] => [x.name, x.revenue, x.vat, x.cost, x.waste, x.expenses, x.shared, x.net, x.orders, x.avg_order, x.per_day])] },
    { name: "العملاء", rows: [["اللوحة", "السيارة", "الطلبات", "المبيعات", "الحالة", "غايب من (يوم)"], ...k.top.map((x): Cell[] => [x.plate, x.car, x.orders, x.revenue, "أحسن العملاء"]), ...k.lost.map((x): Cell[] => [x.plate, x.car, x.orders, x.spent, "بطّل يجي", x.days])] },
    { name: "الطلبات", widths: [10, 12, 20], rows: [["رقم الطلب", "اليوم", "الوقت", "العربة", "الموظف", "الحالة", "الدفع", "الطريقة", "الإجمالي", "الخصم", "اللوحة", "السيارة", "الأصناف", "السبب"],
      ...o.rows.map((x): Cell[] => [x.number, x.day, riyadhTime(x.at), x.truck, x.staff, STATUS_LABEL[x.status] ?? x.status, x.payment_status === "paid" ? "اندفع" : x.payment_status === "refunded" ? "رجعت فلوسه" : "ما اندفع",
        (x.methods ?? []).map((y) => PAYMENT_LABEL[y as PaymentMethod] ?? y).join(" + "), x.total, x.discount, x.plate, x.car, x.items, x.reason]),
      ...(o.count > MAX ? [[], [`هذي أحدث ${MAX} طلب من ${o.count}. نزّل فترة أقصر عشان تشوف الباقي.`]] : [])] },
  ];
  return new Response(new Uint8Array(xlsx(sheets)), { headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename="itruckz-${ctx.range.from}_${ctx.range.to}.xlsx"`, "cache-control": "private, no-store",
  } });
}
