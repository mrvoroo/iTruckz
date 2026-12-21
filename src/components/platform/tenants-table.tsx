"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { BUSINESS, N, Pill, fmtDay, subState, type SubKey, type TenantRow } from "./shared";
import { money } from "@/components/orders/labels";

type Sort = "new" | "sales" | "orders" | "quiet";
const SORTS: [Sort, string][] = [["new", "الأحدث"], ["sales", "الأعلى مبيعات"], ["orders", "الأكثر طلبات"], ["quiet", "الأقل نشاط"]];
const FILTERS: ["all" | SubKey, string][] = [["all", "الكل"], ["active", "مشترك"], ["trial", "تجربة"], ["soon", "قرب ينتهي"], ["stopped", "واقف"]];

// قايمة التركات: بحث وفلتر وترتيب، وكل ترك يفتح شاشته
export function TenantsTable({ rows, base, now }: { rows: TenantRow[]; base: string; now: number }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | SubKey>("all");
  const [sort, setSort] = useState<Sort>("new");
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const withState = rows.map((t) => ({ t, s: subState(t, now) }));
    return withState
      .filter(({ t, s }) => (filter === "all" || s.key === filter) && (!needle || [t.name, t.slug, t.city ?? "", t.owner?.email ?? "", t.owner?.name ?? ""].some((v) => v.toLowerCase().includes(needle))))
      .sort((a, b) => sort === "sales" ? N(b.t.sales) - N(a.t.sales) : sort === "orders" ? N(b.t.orders) - N(a.t.orders)
        : sort === "quiet" ? N(a.t.days_active) - N(b.t.days_active) : Date.parse(b.t.created_at) - Date.parse(a.t.created_at));
  }, [rows, q, filter, sort, now]);

  const chip = (on: boolean) => cn("h-9 shrink-0 rounded-full border-2 px-3.5 text-sm font-semibold", on ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2");

  return (
    <div className="grid gap-4">
      <div className="relative">
        <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر بالاسم أو الرابط أو المدينة أو الإيميل" className="ps-11" aria-label="بحث" />
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([k, l]) => <button key={k} type="button" className={chip(filter === k)} onClick={() => setFilter(k)}>{l}</button>)}
        <span className="mx-1 w-px self-stretch bg-line" />
        {SORTS.map(([k, l]) => <button key={k} type="button" className={chip(sort === k)} onClick={() => setSort(k)}>{l}</button>)}
      </div>
      <p className="text-sm text-ink-3"><span className="num">{list.length}</span> ترك · الأرقام آخر 30 يوم</p>
      <ul className="grid gap-3 md:grid-cols-2">
        {list.map(({ t, s }) => (
          <li key={t.id}>
            <Link href={`${base}/tenants/${t.id}`} className="group grid gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)] transition hover:border-sky-300">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg font-bold">{t.name}</p>
                  <p className="truncate text-xs text-ink-3">{[t.city ?? "مدينة غير محددة", BUSINESS[t.business_type] ?? t.business_type, t.slug].join(" · ")}</p>
                </div>
                <Pill tone={s.tone}>{s.label}</Pill>
                <ChevronLeft className="size-5 shrink-0 self-center text-ink-3 transition group-hover:-translate-x-0.5" />
              </div>
              <dl className="grid grid-cols-4 gap-2 text-center text-xs">
                {[["مبيعات (ريال)", money(Math.round(N(t.sales)))], ["طلبات", String(N(t.orders))], ["عملاء", String(N(t.customers))], ["أيام شغل / 14", String(N(t.days_active))]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-muted px-1 py-2"><dd className="num truncate font-display text-sm font-bold">{v}</dd><dt className="text-ink-3">{k}</dt></div>
                ))}
              </dl>
              <p className="truncate text-xs text-ink-3">{t.owner?.name ?? "—"} · <span dir="ltr">{t.owner?.email ?? ""}</span> · {t.last_order_at ? `آخر طلب ${fmtDay(t.last_order_at)}` : "لسه ما باعش"}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
