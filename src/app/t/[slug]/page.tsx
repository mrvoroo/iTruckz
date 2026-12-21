import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChartColumn, ChevronLeft, ClipboardList, Clock, FileText, History, Landmark, PlusCircle, Receipt, Truck as TruckIcon, UtensilsCrossed, Users, Wallet } from "lucide-react";
import { Badge } from "@/components/kit";
import { ROLE_LABEL } from "@/components/truck/pin-login";
import { TruckLogin } from "@/components/truck/truck-login";
import { DeviceCard } from "@/components/truck/device-card";
import { TruckHeader } from "@/components/truck/truck-header";
import { supabaseConfigured } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager, trialDaysLeft, canSell, renewal, today as businessDay, type Membership } from "@/lib/session";
import { AlertsBanner } from "@/components/alerts/alerts-banner";
import { LiveAlerts } from "@/components/orders/live-alerts";
import { money } from "@/components/orders/labels";
import { SubscriptionEnded, RenewalBanner } from "@/components/truck/subscription-ended";
import { currentDevice } from "@/lib/device";
import { SLUG_RE } from "@/lib/slug";

// رابط العربة (slug.itruckz.com): لوحة المالك، أو شاشة الموظف، أو الدخول
async function Truck({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  if (!supabaseConfigured) return <p className="p-5 text-ink-3">الداتابيز لسه ما انربطت (متغيرات Supabase).</p>;

  const me = await currentMember();
  const base = await baseFor(slug);
  if (me?.member && me.member.tenant.slug === slug) {
    if (me.member.role === "runner" && canSell(me.member.tenant)) redirect(`${base}/order`);
    if (me.member.role === "kitchen" && canSell(me.member.tenant)) redirect(`${base}/kitchen`);
    return isManager(me.member.role) ? <OwnerHome m={me.member} base={base} /> : <StaffHome m={me.member} base={base} />;
  }
  return <TruckLogin slug={slug} base={base} />;
}

async function OwnerHome({ m, base }: { m: Membership; base: string }) {
  const supabase = await supabaseServer();
  const [{ data: products, count }, { data: trucks }, { count: staffCount }, device, { data: today }] = await Promise.all([
    supabase.from("products").select("id, name, price", { count: "exact" }).eq("active", true).order("sort").limit(6),
    supabase.from("trucks").select("id, name").eq("active", true).order("created_at"),
    supabase.from("memberships").select("id", { count: "exact", head: true }).neq("role", "owner").eq("active", true),
    currentDevice(),
    supabase.from("orders").select("id, status, payment_status, total").eq("business_day", businessDay(m)),
  ]);
  const todayOrders = today ?? [];
  const stats = {
    orders: todayOrders.filter((o) => o.status !== "cancelled").length,
    sales: todayOrders.filter((o) => o.payment_status === "paid").reduce((s, o) => s + Number(o.total), 0),
    active: todayOrders.filter((o) => ["new", "preparing", "ready"].includes(o.status)).length,
  };
  const days = trialDaysLeft(m.tenant.trialEndsAt);
  const renew = renewal(m.tenant);
  const linkedTruck = device && device.tenantId === m.tenant.id ? trucks?.find((t) => t.id === device.truckId) : null;

  return (
    <>
      <TruckHeader name={m.tenant.name} home={base || "/"} right={m.tenant.status === "trial" ? <Badge tone={days > 3 ? "info" : "warn"}><Clock className="size-3.5" /> {days} يوم تجربة</Badge> : null} />
      <main className="mx-auto grid max-w-3xl gap-4 p-5">
        <LiveAlerts tenantId={m.tenant.id} role={m.role} initial={todayOrders.map((o) => ({ id: o.id, status: o.status, paymentStatus: o.payment_status }))} />
        <AlertsBanner tenantId={m.tenant.id} base={base} />
        <section>
          <h1 className="font-display text-2xl font-bold">أهلاً {m.displayName} 👋</h1>
          <p className="mt-1 text-ink-3">عربتك جاهزة على <b dir="ltr" className="font-semibold text-ink-2">{m.tenant.slug}</b></p>
        </section>

        {renew && canSell(m.tenant) ? <RenewalBanner kind={renew.kind} days={renew.days} /> : null}
        {!canSell(m.tenant) ? <SubscriptionEnded status={m.tenant.status} /> : (
          <div className="grid grid-cols-2 gap-3">
            <Link href={`${base}/order`} className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-700 text-lg font-semibold text-white shadow-lg shadow-sky-700/20">
              <PlusCircle className="size-6" /> طلب جديد
            </Link>
            <Link href={`${base}/orders`} className="flex h-16 items-center justify-center gap-2 rounded-2xl border border-line bg-card text-lg font-semibold text-ink shadow-[var(--shadow-card)]">
              <ClipboardList className="size-6 text-sky-700" /> الطلبات
            </Link>
          </div>
        )}

        <section aria-label="النهارده" className="grid grid-cols-3 divide-x divide-x-reverse divide-line rounded-[var(--radius-card)] border border-line bg-card py-4 shadow-[var(--shadow-card)]">
          {[["طلبات النهارده", String(stats.orders)], ["المبيعات", `${money(stats.sales)}`], ["شغّالة دلوقتي", String(stats.active)]].map(([label, value]) => (
            <div key={label} className="grid place-items-center gap-0.5 px-2 text-center">
              <span className="num font-display text-2xl font-bold">{value}</span>
              <span className="text-xs text-ink-3">{label}{label === "المبيعات" ? " (ر.س)" : ""}</span>
            </div>
          ))}
        </section>

        {/* الحسابات */}
        <section aria-label="الحسابات" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { href: `${base}/reports`, icon: ChartColumn, label: "التقارير" },
            { href: `${base}/expenses`, icon: Receipt, label: "المصاريف" },
            { href: `${base}/shift`, icon: Wallet, label: "الوردية" },
            { href: `${base}/activity`, icon: History, label: "سجل العمليات" },
          ].map((x) => (
            <Link key={x.href} href={x.href} className="flex h-14 items-center gap-2.5 rounded-2xl border border-line bg-card px-4 font-semibold shadow-[var(--shadow-card)] transition hover:border-sky-200">
              <x.icon className="size-5 shrink-0 text-sky-700" /> {x.label}
            </Link>
          ))}
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <Link href={`${base}/menu`} className="group rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)] transition hover:border-sky-200 sm:col-span-2">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-700"><UtensilsCrossed className="size-5" /></span>
              <div className="flex-1">
                <h2 className="font-display text-lg font-bold">المنيو</h2>
                <p className="text-sm text-ink-3">{count ? `${count} منتج شغّال · دوس للتعديل` : "أضف منتجاتك وأسعارك"}</p>
              </div>
              <ChevronLeft className="size-5 text-ink-3 transition group-hover:-translate-x-0.5" />
            </div>
            {products?.length ? (
              <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {products.map((p) => (
                  <li key={p.id} className="flex items-center justify-between rounded-xl bg-muted px-3 py-2.5 text-sm">
                    <span className="truncate font-semibold">{p.name}</span>
                    <span className="num shrink-0 text-ink-3">{Number(p.price)} ر.س</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Link>

          <Link href={`${base}/staff`} className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)] transition hover:border-sky-200">
            <span className="grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-700"><Users className="size-5" /></span>
            <div className="flex-1">
              <h2 className="font-display text-lg font-bold">الموظفين</h2>
              <p className="text-sm text-ink-3">{staffCount ? `${staffCount} موظف` : "أضف المندوب والمطبخ"}</p>
            </div>
            <ChevronLeft className="size-5 text-ink-3 transition group-hover:-translate-x-0.5" />
          </Link>

          {m.role === "owner" ? (
            <Link href={`${base}/trucks`} className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)] transition hover:border-sky-200">
              <span className="grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-700"><TruckIcon className="size-5" /></span>
              <div className="flex-1">
                <h2 className="font-display text-lg font-bold">العربات</h2>
                <p className="text-sm text-ink-3">{trucks?.length === 1 ? "عربة وحدة" : `${trucks?.length ?? 0} عربات`}</p>
              </div>
              <ChevronLeft className="size-5 text-ink-3 transition group-hover:-translate-x-0.5" />
            </Link>
          ) : null}

          <Link href={`${base}/bank`} className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)] transition hover:border-sky-200">
            <span className="grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-700"><Landmark className="size-5" /></span>
            <div className="flex-1">
              <h2 className="font-display text-lg font-bold">الحسابات البنكية</h2>
              <p className="text-sm text-ink-3">للدفع بالتحويل</p>
            </div>
            <ChevronLeft className="size-5 text-ink-3 transition group-hover:-translate-x-0.5" />
          </Link>

          {m.role === "owner" ? (
            <Link href={`${base}/settings`} className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)] transition hover:border-sky-200">
              <span className="grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-700"><FileText className="size-5" /></span>
              <div className="flex-1">
                <h2 className="font-display text-lg font-bold">بيانات الفاتورة</h2>
                <p className="text-sm text-ink-3">الاسم والرقم الضريبي</p>
              </div>
              <ChevronLeft className="size-5 text-ink-3 transition group-hover:-translate-x-0.5" />
            </Link>
          ) : null}

          <section className="rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
            <DeviceCard slug={m.tenant.slug} trucks={trucks ?? []} linked={linkedTruck && device ? { name: device.name, truckName: linkedTruck.name } : null} />
          </section>
        </div>
      </main>
    </>
  );
}

function StaffHome({ m, base }: { m: Membership; base: string }) {
  return (
    <>
      <TruckHeader name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-md gap-4 p-5 text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-gradient-to-br from-sky-500 to-sky-700 font-display text-2xl font-bold text-white">
          {m.displayName.trim().charAt(0)}
        </span>
        <h1 className="font-display text-2xl font-bold">أهلاً {m.displayName}</h1>
        <Badge>{ROLE_LABEL[m.role]}</Badge>
        {canSell(m.tenant) ? (
          <p className="text-ink-3">{m.role === "kitchen" ? "شاشة المطبخ" : "شاشة الطلبات"} جاية قريب. لما تخلص ورديتك اضغط خروج عشان زميلك يدخل.</p>
        ) : (
          <p role="alert" className="rounded-2xl bg-warn-bg p-4 font-semibold text-warn">اشتراك العربة متوقف، فالبيع واقف. كلّم صاحب العربة.</p>
        )}
      </main>
    </>
  );
}

export default function Page(props: PageProps<"/t/[slug]">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Truck params={props.params} />
    </Suspense>
  );
}
