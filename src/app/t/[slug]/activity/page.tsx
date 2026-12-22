import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import {  BadgeCheck, Boxes, BadgePercent, Ban, CircleDollarSign, Clock, HandCoins, Landmark, Lock, PencilLine, Receipt, Truck, SlidersHorizontal, Unlock, UserCog, UtensilsCrossed, FileText, UserX, type LucideIcon } from "lucide-react";
import { PageSkeleton } from "@/components/kit";
import { ManageShell } from "@/components/truck/manage-shell";
import { ActivityFeed, type ActivityGroup } from "@/components/accounts/activity-feed";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";
import { EXPENSE_LABEL, PAYMENT_LABEL, money, riyadhTime } from "@/components/orders/labels";

export const metadata: Metadata = { title: "سجل العمليات" };

const GROUP: Record<string, ActivityGroup> = { order: "orders", rejected: "orders", shift: "cash", cash: "cash", expenses: "cash", stock: "cash" };
const dayOf = (iso: string) => new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));

type Entry = { id: number; actor: string | null; action: string; entity: string; entity_id: string | null; data: Record<string, unknown> | null; at: string };
type Row = Record<string, unknown>;

const PLAN_LABEL: Record<string, string> = { basic: "أساسي", pro: "احترافي", fleet: "أسطول" };
const ROLE: Record<string, string> = { owner: "مالك", admin: "أدمن", runner: "مندوب", kitchen: "مطبخ" };

/** جملة بسيطة لكل عملية */
function describe(e: Entry, orderNo: Map<string, number>, names: Map<string, string>): { icon: LucideIcon; text: string; tone?: "bad" | "warn" } {
  const d = e.data ?? {};
  const row = (d.new ?? d) as Row;
  const old = (d.old ?? {}) as Row;
  const name = String(row.name ?? row.display_name ?? row.label ?? "");
  const no = e.entity_id && orderNo.has(e.entity_id) ? ` #${orderNo.get(e.entity_id)}` : "";

  switch (e.entity) {
    case "order": {
      if (e.action === "cancel") {
        return { icon: Ban, tone: "bad", text: `ألغى طلب${no}${d.reason ? ` · «${d.reason}»` : ""}${d.refunded ? " · الفلوس رجعت" : ""}` };
      }
      if (e.action === "payment_method") {
        const from = ((d.from ?? []) as Row[]).map((x) => PAYMENT_LABEL[String(x.method) as keyof typeof PAYMENT_LABEL] ?? "").join(" + ");
        const method = PAYMENT_LABEL[String(((d.to ?? {}) as Row).method) as keyof typeof PAYMENT_LABEL] ?? "";
        return { icon: CircleDollarSign, tone: "warn", text: `غيّر دفع طلب${no} من ${from} إلى ${method} · «${String(d.reason ?? "")}»` };
      }
      if (e.action === "refund") return { icon: Ban, tone: "bad", text: `رجّع فلوس طلب${no} بعد التسليم · ${money(Number(d.amount ?? 0))} ر.س · «${String(d.reason ?? "")}»` };
      if (e.action === "no_shift") return { icon: Clock, tone: "bad", text: `طلب${no} كاش ${money(Number(d.cash ?? 0))} ر.س من غير وردية مفتوحة` };
      if (e.action === "late_upload") return { icon: Clock, tone: "warn", text: d.after_expiry ? `طلب${no} انباع بدون نت قبل ما يخلص الاشتراك وارتفع بعده` : `طلب${no} ارتفع بعد أكثر من يوم، فانحسب على وقت الرفع` };
      if (e.action === "late_cash") return { icon: Clock, tone: "warn", text: `طلب${no} كاش ${money(Number(d.cash ?? 0))} ر.س ارتفع بعد ما تقفّلت ورديته · وقته ${riyadhTime(String(d.at))}` };
      if (e.action === "outside_shift") return { icon: Clock, tone: "bad", text: `طلب${no} كاش ${money(Number(d.cash ?? 0))} ر.س وقته برّا أي وردية (${riyadhTime(String(d.at))})، فانحسب على المفتوحة` };
      if (e.action === "old_price") {
        const items = ((d.items ?? []) as Row[]).map((x) => `«${String(x.name)}» ${money(Number(x.used))} بدل ${money(Number(x.current))}`).join("، ");
        return { icon: Clock, tone: "warn", text: `طلب${no} انباع بسعر قديم (الجهاز ما كان متحدّث) · ${items}` };
      }
      if (e.action === "price_mismatch") {
        return { icon: CircleDollarSign, tone: "bad", text: `طلب${no}: الموظف شاف ${money(Number(d.client_total ?? 0))} ر.س والمسجّل ${money(Number(d.total ?? 0))} ر.س` };
      }
      const list = (x: unknown) => ((x ?? []) as Row[]).map((i) => `${String(i.qty)}× ${String(i.name)}${i.options ? ` (${String(i.options)})` : ""}`).join("، ");
      if (e.action === "discount") {
        const who = d.approved_by && d.approved_by !== e.actor ? ` · وافق ${names.get(String(d.approved_by)) ?? "المدير"}` : "";
        return { icon: BadgePercent, tone: "warn", text: `${d.free ? "عطى مجاني" : "خصم"} على طلب${no} · ${money(Number(d.amount ?? 0))} من ${money(Number(d.subtotal ?? 0))} ر.س · «${String(d.reason ?? "")}»${who}` };
      }
      if (e.action === "edit") {
        const plus = list(d.added); const minus = list(d.removed);
        return { icon: PencilLine, tone: d.after_prep && minus ? "bad" : minus ? "warn" : undefined,
          text: `عدّل طلب${no} من ${money(Number(d.from ?? 0))} لـ ${money(Number(d.to ?? 0))} ر.س${plus ? ` · زاد ${plus}` : ""}${minus ? ` · شال ${minus}` : ""}${d.reason ? ` · «${String(d.reason)}»` : ""}` };
      }
      if (e.action === "old_menu") return { icon: Clock, tone: "warn", text: `طلب${no} انباع بمنيو قديم · ${((d.items ?? []) as Row[]).map((x) => `«${String(x.name)}»`).join("، ")}` };
      if (e.action === "sold_out_late") return { icon: Clock, tone: "warn", text: `طلب${no} بدون نت وفيه صنف كان خلصان · ${((d.items ?? []) as Row[]).map((x) => `«${String(x.name)}»`).join("، ")}` };
      const to = (d.to ?? {}) as Row;
      if (to.payment === "paid") return { icon: CircleDollarSign, text: `سجّل دفع طلب${no} · ${PAYMENT_LABEL[String(to.method) as keyof typeof PAYMENT_LABEL] ?? ""}` };
      return { icon: CircleDollarSign, tone: "warn", text: `رجّع طلب${no} إلى «ما اندفع»` };
    }
    case "shift": {
      if (e.action === "open") {
        const gap = Number(d.opening_gap ?? 0);
        return { icon: Unlock, tone: gap ? "warn" : undefined, text: `فتح الوردية · كاش البداية ${money(Number(d.opening_cash ?? 0))} ر.س${gap ? ` · ${gap < 0 ? "ناقص" : "زايد"} ${money(Math.abs(gap))} عن اللي انترك` : ""}` };
      }
      const diff = Number(d.difference ?? 0);
      const card = Number(d.card_difference ?? 0);
      return { icon: Lock, tone: diff < 0 || card < 0 ? "bad" : diff > 0 || card > 0 ? "warn" : undefined,
        text: `قفّل الوردية · ${diff === 0 ? "مضبوط" : diff < 0 ? `عجز ${money(-diff)} ر.س` : `زيادة ${money(diff)} ر.س`}${card ? ` · الشبكة ${card < 0 ? "ناقصة" : "زايدة"} ${money(Math.abs(card))} ر.س` : ""}` };
    }
    case "cash": {
      const amount = `${money(Math.abs(Number(d.amount ?? 0)))} ر.س`;
      const note = d.note ? ` · «${d.note}»` : "";
      if (e.action === "void") return { icon: HandCoins, tone: "warn", text: `تراجع عن حركة درج · ${amount}${note}` };
      if (e.action === "handover") return { icon: HandCoins, text: `سلّم كاش ${amount} لـ ${names.get(String(d.received_by)) ?? "المدير"}${d.after_close ? " بعد التقفيل" : ""}${note}` };
      if (e.action === "in") return { icon: HandCoins, text: `أضاف كاش للدرج · ${amount}${note}` };
      return { icon: Receipt, text: `مصروف من الدرج · ${EXPENSE_LABEL[String(d.category)] ?? ""} ${amount}${note}` };
    }
    case "rejected":
      return { icon: Ban, tone: "warn", text: `راجع طلب ما انقبل${d.note ? ` · «${d.note}»` : ""}` };
    case "rules":
      return { icon: SlidersHorizontal, tone: "warn", text: "غيّر قواعد التنبيهات" };
    case "expenses": {
      const label = `${EXPENSE_LABEL[String(row.category)] ?? "مصروف"} ${money(Number(row.amount ?? 0))} ر.س`;
      return { icon: Receipt, tone: e.action === "delete" ? "warn" : undefined, text: e.action === "insert" ? `أضاف مصروف · ${label}` : e.action === "delete" ? `مسح مصروف · ${label}` : `عدّل مصروف · ${label}` };
    }
    case "stock": {
      const what = `${Number(d.qty ?? 0)} من «${name}»`;
      if (e.action === "purchase") return { icon: Boxes, text: `اشترى ${what} بـ ${money(Number(d.amount ?? 0))} ر.س${d.drawer ? " من الدرج" : ""}` };
      if (e.action === "purchase_undo") return { icon: Boxes, tone: "warn", text: `تراجع عن شراء ${what} · ${money(Number(d.amount ?? 0))} ر.س` };
      if (e.action === "waste") return { icon: Boxes, tone: "warn", text: `سجّل تلف ${what} · «${String(d.reason ?? "")}»` };
      return { icon: Boxes, text: `عدّ البضاعة · ${((d.items ?? []) as Row[]).map((x) => `${String(x.name)} ${Number(x.counted ?? 0)}`).join("، ")}` };
    }
    case "stock_items": {
      if (e.action === "insert") return { icon: Boxes, text: `بدأ يعدّ «${name}»` };
      if (e.action === "pause") return { icon: Boxes, tone: "warn", text: `وقّف عدّ «${name}»` };
      if (e.action === "resume") return { icon: Boxes, text: `رجّع عدّ «${name}» من جديد` };
      return { icon: Boxes, tone: JSON.stringify(old.usage) !== JSON.stringify(row.usage) ? "warn" : undefined, text: JSON.stringify(old.usage) !== JSON.stringify(row.usage) ? `غيّر المنتجات اللي تنقص من «${name}»` : `عدّل بيانات «${name}» في البضاعة` };
    }
    case "option_groups":
    case "options": {
      const what = e.entity === "options" ? "اختيار" : "مجموعة";
      if (e.action === "link") return { icon: UtensilsCrossed, text: `غيّر المنتجات اللي عليها «${String(d.name ?? "")}»` };
      if (e.action === "insert") return { icon: UtensilsCrossed, text: `أضاف ${what} «${name}»${Number(row.price ?? 0) ? ` بـ ${money(Number(row.price))} ر.س` : ""}` };
      if (old.price !== undefined && Number(old.price) !== Number(row.price)) return { icon: UtensilsCrossed, text: `غيّر سعر اختيار «${name}» من ${money(Number(old.price))} لـ ${money(Number(row.price))} ر.س` };
      if (old.active !== row.active && !row.active) return { icon: UtensilsCrossed, tone: "warn", text: `شال ${what} «${name}»` };
      return { icon: UtensilsCrossed, text: `عدّل ${what} «${name}»` };
    }
    case "products": {
      if (e.action === "options") return { icon: UtensilsCrossed, text: `غيّر اختيارات «${String(d.name ?? "")}»` };
      if (old.sold_out_on !== row.sold_out_on && e.action === "update") return { icon: UtensilsCrossed, tone: row.sold_out_on ? "warn" : undefined, text: row.sold_out_on ? `علّم «${name}» خلص اليوم` : `رجّع «${name}» للبيع` };
      if (e.action === "insert") return { icon: UtensilsCrossed, text: `أضاف منتج «${name}» بـ ${money(Number(row.price ?? 0))} ر.س` };
      if (e.action === "delete") return { icon: UtensilsCrossed, tone: "warn", text: `مسح منتج «${name}»` };
      if (old.price !== undefined && Number(old.price) !== Number(row.price)) return { icon: UtensilsCrossed, text: `غيّر سعر «${name}» من ${money(Number(old.price))} إلى ${money(Number(row.price))} ر.س` };
      if (old.active !== undefined && old.active !== row.active) return { icon: UtensilsCrossed, text: `${row.active ? "شغّل" : "وقّف"} «${name}»` };
      if (old.sample_price && !row.sample_price) return { icon: UtensilsCrossed, text: `راجع سعر «${name}» · ${money(Number(row.price ?? 0))} ر.س` };
      return { icon: UtensilsCrossed, text: `عدّل منتج «${name}»` };
    }
    case "memberships": {
      if (e.action === "insert") return { icon: UserCog, text: `أضاف ${ROLE[String(row.role)] ?? "موظف"} «${name}»` };
      if (e.action === "delete") return { icon: UserCog, tone: "warn", text: `حذف «${name}»` };
      if (old.active !== undefined && old.active !== row.active) return { icon: UserCog, tone: row.active ? undefined : "warn", text: `${row.active ? "رجّع" : "وقّف"} «${name}»` };
      if (old.display_name !== undefined && old.display_name !== row.display_name) return { icon: UserCog, text: `غيّر اسم «${String(old.display_name)}» إلى «${name}»` };
      return { icon: UserCog, text: `عدّل بيانات «${name}»` };
    }
    case "categories":
      return { icon: UtensilsCrossed, text: `${e.action === "insert" ? "أضاف" : e.action === "delete" ? "مسح" : "عدّل"} تصنيف «${name}»` };
    case "trucks":
      return { icon: Truck, text: `${e.action === "insert" ? "أضاف" : e.action === "delete" ? "مسح" : "عدّل"} عربة «${name}»` };
    case "bank_accounts":
      return { icon: Landmark, text: `${e.action === "insert" ? "أضاف" : e.action === "delete" ? "مسح" : "عدّل"} حساب بنكي «${name}»` };
    case "tenant":
      if (e.action === "suspend") return { icon: Ban, tone: "bad", text: "الاشتراك توقف" };
      if (e.action === "resume") return { icon: Truck, text: "الاشتراك رجع" };
      if (e.action === "extend_trial") return { icon: Clock, text: `التجربة تمدّدت ${Number(d.days ?? 0)} أيام` };
      return { icon: Truck, text: "سجّل العربة على iTruckz" };
    case "subscription":
      return { icon: BadgeCheck, text: `تفعّل الاشتراك (${PLAN_LABEL[String(d.plan)] ?? ""}) إلى ${String(d.until ?? "")}` };
    case "customer":
      return { icon: UserX, tone: "warn", text: `مسح بيانات عميل بطلبه · ${Number(d.orders ?? 0)} طلب باقي من غير اسمه` };
    case "einvoice":
      if (e.action === "state") return { icon: FileText, tone: d.to === "paused" ? "bad" : undefined, text: `${d.to === "paused" ? "وقّف" : "شغّل"} الربط مع هيئة الزكاة${d.reason ? ` · «${String(d.reason)}»` : ""}` };
      return { icon: FileText, text: e.action === "linked" ? "ربط العربة مع هيئة الزكاة" : "حدّث الربط مع هيئة الزكاة" };
    default:
      return { icon: Receipt, text: `${e.action} ${e.entity}` };
  }
}

async function Activity({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(me.member.role)) redirect(base || "/");

  const supabase = await supabaseServer();
  const [{ data: rows }, { data: people }] = await Promise.all([
    supabase.from("audit_log").select("id, actor, action, entity, entity_id, data, at").order("at", { ascending: false }).limit(150),
    supabase.from("memberships").select("user_id, display_name"),
  ]);
  const entries = (rows ?? []) as Entry[];
  const names = new Map((people ?? []).map((p) => [p.user_id, p.display_name]));
  const orderIds = [...new Set(entries.filter((e) => e.entity === "order" && e.entity_id).map((e) => e.entity_id!))];
  const { data: orders } = orderIds.length ? await supabase.from("orders").select("id, number").in("id", orderIds) : { data: [] };
  const orderNo = new Map((orders ?? []).map((o) => [o.id, o.number as number]));

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} help="activity" title="سجل العمليات" subtitle="كل إلغاء ودفع وتعديل: مين سوّاه ومتى.">
      <ActivityFeed items={entries.map((e) => {
        const x = describe(e, orderNo, names);
        return { id: e.id, group: GROUP[e.entity] ?? "setup", tone: x.tone, icon: <x.icon className="size-5" />, text: x.text, who: (e.actor && names.get(e.actor)) || "iTruckz", day: dayOf(e.at), time: riyadhTime(e.at, false) };
      })} />
    </ManageShell>
  );
}

export default function ActivityPage(props: PageProps<"/t/[slug]/activity">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Activity params={props.params} />
    </Suspense>
  );
}
