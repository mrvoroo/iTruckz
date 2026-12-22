import { CircleAlert, ShieldCheck } from "lucide-react";
import { Badge, Notice } from "@/components/kit";
import { riyadhTime } from "@/components/orders/labels";
import { Panel } from "@/components/platform/shared";

export type AppError = { id: string; tenant_id: string | null; tenant: string | null; code: string; screen: string; version: string; count: number; first_at: string; last_at: string; critical: boolean };

/** أخطاء آخر 7 أيام. اللي في البيع والدفع والوردية فوق وبالأحمر */
export function AppErrors({ rows }: { rows: AppError[] | null }) {
  if (!rows) return <Notice tone="bad" icon={CircleAlert} role="alert">ما قدرنا نجيب سجل الأخطاء. حدّث الصفحة.</Notice>;
  if (!rows.length) return <Notice tone="good" icon={ShieldCheck}>ولا خطأ في آخر 7 أيام.</Notice>;
  const urgent = rows.filter((r) => r.critical);
  const rest = rows.filter((r) => !r.critical);
  return (
    <Panel title="أخطاء آخر 7 أيام">
      {urgent.length ? (
        <Notice tone="bad" icon={CircleAlert} role="alert">
          <p className="font-bold">في البيع أو الدفع أو الوردية</p>
          <Rows rows={urgent} />
        </Notice>
      ) : null}
      {rest.length ? (
        <details open={!urgent.length}>
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold text-ink-2">{urgent.length ? "باقي الأخطاء" : "الأخطاء"} ({rest.length})</summary>
          <Rows rows={rest} />
        </details>
      ) : null}
    </Panel>
  );
}

function Rows({ rows }: { rows: AppError[] }) {
  return (
    <ul className="mt-2 grid gap-3">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-0.5">
          <span className="flex items-center gap-2">
            <b className="min-w-0 truncate">{r.tenant ?? "قبل الدخول"}</b>
            <Badge tone={r.critical ? "bad" : "info"}><span className="num">{r.count}</span> مرة</Badge>
          </span>
          <span dir="ltr" className="text-start font-mono text-sm break-all">{r.code} · {r.screen} · {r.version}</span>
          <span className="text-sm opacity-80">آخرها {riyadhTime(r.last_at)}</span>
        </li>
      ))}
    </ul>
  );
}
