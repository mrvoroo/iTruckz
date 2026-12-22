import { CircleAlert } from "lucide-react";
import { Notice } from "@/components/kit";
import { riyadhTime } from "@/components/orders/labels";

export type LateTruck = { id: string; name: string; environment: string; late: number; problem: number; uninvoiced: number; due_at: string; error: string | null };

const ENV: Record<string, string> = { sandbox: "تجربة", simulation: "محاكاة", production: "تشغيل" };

/** فواتير قربت على مهلة الهيئة (24 ساعة) أو وقفت. ما بيظهرش لو كله تمام، وبيظهر لو ما قدرناش نتأكد */
export function EInvoiceAlert({ rows }: { rows: LateTruck[] | null }) {
  if (!rows) return <Notice tone="bad" icon={CircleAlert} role="alert">ما قدرناش نتأكد من فواتير هيئة الزكاة. حدّث الصفحة.</Notice>;
  if (!rows.length) return null;
  return (
    <Notice tone="bad" icon={CircleAlert} role="alert">
      <p className="font-bold">فواتير محتاجة تدخّل قبل مهلة الهيئة</p>
      <ul className="mt-2 grid gap-2">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="font-semibold">{r.name}</span> ({ENV[r.environment] ?? r.environment}):{" "}
            {[r.late ? `${r.late} مستنية من أكتر من 20 ساعة` : null, r.problem ? `${r.problem} مرفوضة أو بياناتها غلط` : null, r.uninvoiced ? `${r.uninvoiced} بيع من غير فاتورة` : null].filter(Boolean).join("، ")}
            {" · "}أقرب مهلة {riyadhTime(r.due_at)}
            {r.error ? <span dir="ltr" className="mt-0.5 block truncate text-start text-xs font-normal opacity-80">{r.error}</span> : null}
          </li>
        ))}
      </ul>
    </Notice>
  );
}
