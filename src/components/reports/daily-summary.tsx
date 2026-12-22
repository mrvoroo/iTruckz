import Link from "next/link";
import { ChevronLeft, MoonStar } from "lucide-react";
import { Card } from "@/components/kit";
import { supabaseServer } from "@/lib/supabase/server";
import { dowOf, longDay, reportQuery } from "@/lib/reports";
import { DifferenceBadge } from "./money-views";
import { Delta, sar } from "./parts";
import type { Daily } from "./types";

/** ملخص آخر يوم: يطلع بعد ما تتقفل آخر وردية، ويختفي أول ما تبدأ وردية جديدة */
export async function DailySummary({ tenantId, base }: { tenantId: string; base: string }) {
  const { data } = await (await supabaseServer()).rpc("daily_summary", { p_tenant: tenantId });
  const d = data as Daily | null;
  if (!d) return null;
  return (
    <section aria-label="ملخص آخر دوام">
      <Card className="grid gap-4">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-night-900 text-saffron-400"><MoonStar className="size-5" /></span>
          <div className="min-w-0 flex-1"><h2 className="font-display text-lg font-bold">ملخص {dowOf(d.day)} {longDay(d.day)}</h2><p className="text-sm text-ink-3">خلص الدوام وتقفّلت كل الورديات</p></div>
        </div>
        <div>
          <p className="flex items-baseline gap-2"><span className="num font-display text-4xl font-bold leading-none">{sar(d.net)}</span><span className="text-ink-3">ر.س صافي</span></p>
          <div className="mt-2"><Delta change={d.change} vs={`${dowOf(d.day)} اللي قبله`} /></div>
        </div>
        <p className="flex items-center gap-2 text-sm text-ink-3">الدرج عند التقفيل <DifferenceBadge value={d.difference} /></p>
        <dl className="grid grid-cols-2 gap-x-5 sm:grid-cols-4">
          {([["المبيعات", d.revenue, "ر.س"], ["الطلبات", d.orders ?? d.sold, ""], ["استلمته الإدارة", d.handed, "ر.س"], ["باقي في الدرج", d.drawer, "ر.س"]] as const).map(([k, v, u]) => (
            <div key={k} className="border-t border-line py-2"><dt className="text-sm text-ink-3">{k}</dt><dd className="font-display text-lg font-bold"><span className="num">{sar(v)}</span> <small className="font-normal text-ink-3">{u}</small></dd></div>
          ))}
        </dl>
        {d.top ? <p className="text-sm text-ink-2">أكثر صنف انباع: <b>{d.top.name}</b> (<span className="num">{sar(d.top.qty)}</span> حبة)</p> : null}
        <Link href={`${base}/reports/profit?${reportQuery({ key: "custom", from: d.day, to: d.day }, null)}`} className="-mb-2 inline-flex min-h-12 items-center gap-1 font-semibold text-sky-700">التفاصيل <ChevronLeft aria-hidden className="size-4" /></Link>
      </Card>
    </section>
  );
}


