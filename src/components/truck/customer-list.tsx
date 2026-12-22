"use client";

import { useState, useTransition } from "react";
import { CarFront, LoaderCircle, Search, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, IconTile, Notice, listCard } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { money, riyadhTime } from "@/components/orders/labels";
import { eraseCustomer, findCustomers, type FoundCustomer } from "@/app/t/[slug]/customer-actions";
import { safely } from "@/lib/safely";

/** بحث باللوحة أو الجوال، ومسح بيانات عميل طلب كذا */
export function CustomerList({ slug, initial }: { slug: string; initial: FoundCustomer[] }) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [picked, setPicked] = useState<FoundCustomer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [erased, setErased] = useState(false);
  const [pending, start] = useTransition();

  const search = () => start(async () => {
    setError(null); setErased(false);
    const r = await safely(findCustomers(slug, query));
    if (r.error || !("rows" in r) || !r.rows) return setError(r.error ?? "ما قدرنا نبحث.");
    setRows(r.rows); setAsked(query.trim());
  });
  const erase = (c: FoundCustomer) => start(async () => {
    setError(null);
    const r = await safely(eraseCustomer(c.id));
    if (r.error) return setError(r.error);
    setRows((list) => list.filter((x) => x.id !== c.id)); setPicked(null); setErased(true);
  });

  return (
    <>
      <form role="search" className="flex gap-2" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <Input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="لوحة السيارة أو الجوال" placeholder="لوحة السيارة أو الجوال" autoComplete="off" className="flex-1" />
        <Button type="submit" disabled={pending}>{pending && !picked ? <LoaderCircle className="animate-spin" /> : <Search />} ابحث</Button>
      </form>
      {erased ? <Notice tone="good" icon={ShieldCheck} role="status">انمسحت بيانات العميل. طلباته وفواتيره باقية من غير اسمه.</Notice> : null}
      {error && !picked ? <ErrorNote text={error} /> : null}

      {rows.length ? (
        <section aria-labelledby="found" className="grid gap-2">
          <h2 id="found" className="px-1 font-display text-lg font-bold">{asked ? `نتيجة «${asked}»` : "آخر العملاء"}</h2>
          <ul className={listCard}>
            {rows.map((c) => (
              <li key={c.id} className="flex items-center gap-3 p-4">
                <IconTile icon={CarFront} />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold leading-snug"><bdi>{c.plate ?? c.phone ?? "من غير لوحة"}</bdi></p>
                  <p className="text-sm text-ink-3">{[c.car, c.plate && c.phone ? <bdi key="p" className="num">{c.phone}</bdi> : null].filter(Boolean).map((x, i) => <span key={i}>{i ? " · " : ""}{x}</span>)}</p>
                  <p className="text-sm text-ink-2"><span className="num">{c.orders_count}</span> طلب · دفع <span className="num">{money(Number(c.total_paid))}</span> ر.س{c.last_order_at ? ` · آخر مرة ${riyadhTime(c.last_order_at)}` : ""}</p>
                </div>
                <Button variant="ghost" size="icon" className="text-bad hover:text-bad" aria-label={`امسح بيانات ${c.plate ?? c.phone ?? "العميل"}`} onClick={() => { setError(null); setErased(false); setPicked(c); }}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <EmptyState icon={CarFront} title={asked ? "ما لقينا أحد" : "ما فيه عملاء للحين"} text={asked ? "تأكد من اللوحة، أو جرّب الجوال." : "أول ما تكتب لوحة سيارة في طلب، يطلع صاحبها هنا."} />
      )}

      {picked ? (
        <Sheet title="تمسح بيانات العميل؟" onClose={() => setPicked(null)}
          footer={<Button variant="destructive" size="xl" className="w-full" disabled={pending} onClick={() => erase(picked)}>{pending ? <LoaderCircle className="animate-spin" /> : <Trash2 />} امسح نهائياً</Button>}>
          <p className="text-lg"><bdi className="font-bold">{picked.plate ?? picked.phone ?? "العميل"}</bdi>{picked.car ? ` · ${picked.car}` : ""}</p>
          <ul className="grid list-disc gap-1.5 ps-5 text-ink-2">
            <li>تنمسح لوحته وجواله وسيارته وملاحظات طلباته.</li>
            <li>طلباته وفواتيره ومبيعاتك تبقى مثل ما هي.</li>
            <li>ما ترجع، ولو اشترى مرة ثانية يكون عميل جديد.</li>
          </ul>
          {error ? <ErrorNote text={error} /> : null}
        </Sheet>
      ) : null}
    </>
  );
}
