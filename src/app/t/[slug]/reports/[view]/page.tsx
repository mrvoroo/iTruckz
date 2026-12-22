import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageSkeleton } from "@/components/kit";
import { ReportShell } from "@/components/reports/parts";
import { CashView, ProfitView, TrucksView, VatView } from "@/components/reports/money-views";
import { CustomersView, KitchenView, MenuView, StaffView, TimesView } from "@/components/reports/work-views";
import { reportCtx, type ReportCtx } from "@/lib/report-data";
import { today as businessDay, currentMember } from "@/lib/session";
import { quarters } from "@/lib/reports";

type View = { title: string; subtitle?: string; trucks?: boolean; filters?: boolean; body: (p: { ctx: ReportCtx }) => Promise<React.ReactNode> };
const VIEWS: Record<string, View> = {
  profit: { title: "كم كسبت فعلاً؟", body: ProfitView },
  cash: { title: "فلوسي وين؟", body: CashView },
  staff: { title: "مين يغلط؟", body: StaffView },
  menu: { title: "وش أبيع أكثر؟", body: MenuView },
  times: { title: "متى أشتغل؟", body: TimesView },
  trucks: { title: "أي عربة أحسن؟", trucks: false, body: TrucksView },
  customers: { title: "عملائي يرجعون؟", body: CustomersView },
  kitchen: { title: "المطبخ سريع؟", subtitle: "من وصول الطلب لين يصير جاهز", body: KitchenView },
  vat: { title: "كم الضريبة؟", filters: false, body: VatView },
};
const viewOf = (v: string) => (Object.hasOwn(VIEWS, v) ? VIEWS[v] : null);

export async function generateMetadata({ params }: PageProps<"/t/[slug]/reports/[view]">): Promise<Metadata> {
  return { title: viewOf((await params).view)?.title ?? "التقارير" };
}

async function Report({ params, searchParams }: PageProps<"/t/[slug]/reports/[view]">) {
  const { slug, view } = await params, sp = await searchParams, v = viewOf(view);
  if (!v) notFound();
  // الإقرار ربع سنوي: الفترة ربع مش يوم
  let fixed;
  if (view === "vat") {
    const m = (await currentMember())?.member, list = m ? quarters(businessDay(m)) : [], q = list.find((x) => x.key === sp.q) ?? list[0];
    if (q) fixed = { key: "custom" as const, from: q.from, to: q.to };
  }
  const ctx = await reportCtx(slug, view === "vat" || view === "trucks" ? { ...sp, truck: undefined } : sp, fixed);
  return <ReportShell ctx={ctx} view={view} title={v.title} subtitle={v.subtitle} trucks={v.trucks} filters={v.filters}><v.body ctx={ctx} /></ReportShell>;
}

export default function Page(props: PageProps<"/t/[slug]/reports/[view]">) {
  return <Suspense fallback={<PageSkeleton width="max-w-3xl" rows={5} />}><Report {...props} /></Suspense>;
}
