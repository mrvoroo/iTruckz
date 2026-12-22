import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChartColumn, Check, ChefHat, ChevronLeft, CircleAlert, CirclePlus, ClipboardList, Clock, FileText, History, Landmark, Receipt, Truck as TruckIcon, UtensilsCrossed, Users, Wallet, type LucideIcon } from "lucide-react";
import { Avatar, Awning, Badge, Card, IconTile, Notice, PageSkeleton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TruckLogin } from "@/components/truck/truck-login";
import { DeviceCard } from "@/components/truck/device-card";
import { TruckHeader } from "@/components/truck/truck-header";
import { supabaseConfigured } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager, trialDaysLeft, canSell, renewal, today as businessDay, type Membership } from "@/lib/session";
import { DailySummary } from "@/components/reports/daily-summary";
import { AlertsBanner } from "@/components/alerts/alerts-banner";
import { LiveAlerts } from "@/components/orders/live-alerts";
import { money, ROLE_LABEL } from "@/components/orders/labels";
import { SubscriptionEnded, RenewalBanner } from "@/components/truck/subscription-ended";
import { currentDevice } from "@/lib/device";
import { SLUG_RE } from "@/lib/slug";

// رابط العربة (slug.itruckz.com): لوحة المالك، أو شاشة الموظف، أو الدخول
async function Truck({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  if (!supabaseConfigured) return <Notice tone="warn" className="m-5">قاعدة البيانات ما انربطت للحين (متغيرات Supabase).</Notice>;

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
  const [{ count }, { data: trucks }, { count: staffCount }, device, { data: today }, { data: anyOrder }] = await Promise.all([
    supabase.from("products").select("id", { count: "exact", head: true }).eq("active", true),
    supabase.from("trucks").select("id, name").eq("active", true).order("created_at"),
    supabase.from("memberships").select("id", { count: "exact", head: true }).neq("role", "owner").eq("active", true),
    currentDevice(),
    supabase.from("orders").select("id, status, payment_status, total").eq("business_day", businessDay(m)),
    supabase.from("orders").select("id").limit(1),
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
  const selling = canSell(m.tenant);
  const steps: Step[] = [
    { done: Boolean(count), href: `${base}/menu`, title: "المنيو", text: count ? `${count} ${count > 10 ? "صنف" : "أصناف"} جاهزة، راجع الأسعار` : "أضف أصنافك وأسعارك" },
    { done: Boolean(staffCount), href: `${base}/staff`, title: "الموظفين", text: "أضف المندوب والمطبخ، كل واحد برمز" },
    { done: Boolean(anyOrder?.length), href: `${base}/order`, title: "أول طلب", text: "سجّل طلب وشوفه يوصل المطبخ" },
  ];

  return (
    <>
      <TruckHeader name={m.tenant.name} home={base || "/"} right={m.tenant.status === "trial" ? <Badge tone={days > 3 ? "info" : "warn"}><Clock className="size-3.5" /> باقي <span className="num">{days}</span> يوم</Badge> : null} />
      <main className="mx-auto grid max-w-3xl gap-5 p-4 pb-10 sm:p-5 sm:pb-12">
        <LiveAlerts tenantId={m.tenant.id} role={m.role} initial={todayOrders.map((o) => ({ id: o.id, status: o.status, paymentStatus: o.payment_status }))} />
        <AlertsBanner tenantId={m.tenant.id} base={base} />
        {renew && selling ? <RenewalBanner kind={renew.kind} days={renew.days} /> : null}
        {!selling ? <SubscriptionEnded status={m.tenant.status} /> : null}

        {/* الليلة: المبيعات والزرار اللي يبيع */}
        <section aria-label="اليوم" className="relative overflow-hidden rounded-[26px] bg-night-900 text-night-ink shadow-xl shadow-night-900/25">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(28rem_16rem_at_15%_0%,rgb(251_178_36/0.22),transparent_70%)]" />
          <Awning className="relative h-7" />
          <div className="relative grid gap-5 p-5 sm:p-7">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
              <div>
                <h1 className="text-night-ink-2">أهلاً {m.displayName}، مبيعات اليوم</h1>
                <p className="mt-1 flex items-baseline gap-2 font-display text-6xl font-bold leading-none tracking-tight sm:text-7xl">
                  <span className="num">{money(stats.sales)}</span> <span className="text-xl font-semibold text-night-ink-2">ر.س</span>
                </p>
              </div>
              <dl className="flex gap-7">
                <div><dt className="text-sm text-night-ink-2">الطلبات</dt><dd className="num font-display text-3xl font-bold">{stats.orders}</dd></div>
                <div>
                  <dt className="text-sm text-night-ink-2">شغّالة الحين</dt>
                  <dd className="flex items-center gap-2 font-display text-3xl font-bold">
                    <span className="num">{stats.active}</span>
                    {stats.active ? <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-saffron-400" /> : null}
                  </dd>
                </div>
              </dl>
            </div>
            {selling ? (
              <Button asChild size="xl" variant="sun" className="h-16 text-xl font-bold">
                <Link href={`${base}/order`}><CirclePlus /> طلب جديد</Link>
              </Button>
            ) : null}
          </div>
        </section>

        <Suspense><DailySummary tenantId={m.tenant.id} base={base} /></Suspense>

        {steps.some((s) => !s.done) && selling ? <FirstSteps steps={steps} /> : null}

        <section aria-labelledby="work" className="grid gap-3">
          <h2 id="work" className="px-1 font-display text-lg font-bold">الشغل</h2>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {[
              { href: `${base}/orders`, icon: ClipboardList, label: "الطلبات", n: stats.active },
              { href: `${base}/kitchen`, icon: ChefHat, label: "المطبخ" },
              { href: `${base}/shift`, icon: Wallet, label: "الوردية" },
              { href: `${base}/reports`, icon: ChartColumn, label: "التقارير" },
              { href: `${base}/expenses`, icon: Receipt, label: "المصاريف" },
              { href: `${base}/activity`, icon: History, label: "السجل" },
            ].map((x) => (
              <Link key={x.href} href={x.href} className="relative grid min-h-26 content-center justify-items-center gap-2 rounded-[var(--radius-card)] bg-card p-3 font-semibold shadow-[var(--shadow-card)] ring-1 ring-line/70 transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.97]">
                <x.icon aria-hidden className="size-7 text-sky-700" strokeWidth={1.9} /> {x.label}
                {x.n ? <span className="num absolute end-2.5 top-2.5 grid h-6 min-w-6 place-items-center rounded-full bg-sky-700 px-1.5 text-sm font-bold text-white">{x.n}</span> : null}
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="setup" className="grid gap-3">
          <h2 id="setup" className="px-1 font-display text-lg font-bold">إعداد العربة</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-card shadow-[var(--shadow-card)] ring-1 ring-line/70">
            <Row href={`${base}/menu`} icon={UtensilsCrossed} title="المنيو" text={count ? `${count} صنف شغّال` : "أضف أصنافك وأسعارك"} />
            <Row href={`${base}/staff`} icon={Users} title="الموظفين" text={staffCount ? `${staffCount} ${staffCount > 2 && staffCount < 11 ? "موظفين" : "موظف"}` : "أضف المندوب والمطبخ"} />
            {m.role === "owner" ? <Row href={`${base}/trucks`} icon={TruckIcon} title="العربات" text={trucks?.length === 1 ? "عربة وحدة" : trucks?.length === 2 ? "عربتين" : `${trucks?.length ?? 0} عربات`} /> : null}
            <Row href={`${base}/bank`} icon={Landmark} title="الحسابات البنكية" text="للدفع بالتحويل" />
            {m.role === "owner" ? <Row href={`${base}/settings`} icon={FileText} title="بيانات الفاتورة" text="الاسم والرقم الضريبي" /> : null}
          </ul>
          <Card>
            <DeviceCard slug={m.tenant.slug} trucks={trucks ?? []} linked={linkedTruck && device ? { name: device.name, truckName: linkedTruck.name } : null} />
          </Card>
        </section>
      </main>
    </>
  );
}

function Row({ href, icon, title, text }: { href: string; icon: LucideIcon; title: string; text: string }) {
  return (
    <li>
      <Link href={href} className="group flex min-h-18 items-center gap-3 px-4 py-3 transition-colors hover:bg-sky-50 focus-visible:-outline-offset-3">
        <IconTile icon={icon} />
        <span className="min-w-0 flex-1"><b className="block font-display text-lg font-bold leading-snug">{title}</b><span className="text-sm text-ink-3">{text}</span></span>
        <ChevronLeft aria-hidden className="size-5 text-ink-3 transition-transform group-hover:-translate-x-0.5" />
      </Link>
    </li>
  );
}

type Step = { done: boolean; href: string; title: string; text: string };
/** أول مرة: 3 خطوات، والخطوة الجاية وحدها اللي ملوّنة. تختفي لما تخلص */
function FirstSteps({ steps }: { steps: Step[] }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <section aria-labelledby="first" className="grid gap-3">
      <h2 id="first" className="px-1 font-display text-lg font-bold">باقي {steps.filter((s) => !s.done).length === 1 ? "خطوة وحدة" : "خطوات بسيطة"} وتبدأ البيع</h2>
      <ol className="grid gap-2.5 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Link href={s.href} aria-current={i === current ? "step" : undefined}
              className={cn("flex h-full min-h-18 items-center gap-3 rounded-[var(--radius-card)] p-4 transition-transform duration-150 active:scale-[0.98]",
                i === current ? "bg-saffron-200 text-saffron-900 ring-2 ring-saffron-400" : "bg-card ring-1 ring-line/70")}>
              <span className={cn("num grid size-9 shrink-0 place-items-center rounded-full font-display font-bold", s.done ? "bg-good text-white" : i === current ? "bg-saffron-900 text-saffron-200" : "bg-muted text-ink-2")}>
                {s.done ? <Check aria-label="تم" className="size-5" strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-0"><b className="block font-display text-lg font-bold leading-snug">{s.title}</b><span className={cn("block text-sm leading-snug", i !== current && "text-ink-3")}>{s.text}</span></span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StaffHome({ m, base }: { m: Membership; base: string }) {
  return (
    <>
      <TruckHeader name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-md justify-items-center gap-4 p-5 pt-12 text-center">
        <Avatar name={m.displayName} className="size-20 text-3xl" />
        <h1 className="font-display text-3xl font-bold">أهلاً {m.displayName}</h1>
        <Badge>{ROLE_LABEL[m.role]}</Badge>
        {canSell(m.tenant) ? (
          <p className="text-ink-3">إذا خلصت ورديتك اضغط خروج عشان يدخل زميلك.</p>
        ) : (
          <Notice tone="warn" icon={CircleAlert} role="alert" className="text-start text-base">اشتراك العربة موقوف، والبيع واقف. كلّم صاحب العربة.</Notice>
        )}
      </main>
    </>
  );
}

export default function Page(props: PageProps<"/t/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton width="max-w-3xl" rows={4} />}>
      <Truck params={props.params} />
    </Suspense>
  );
}
