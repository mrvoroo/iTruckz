import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { PageSkeleton } from "@/components/kit";
import { PlatformLogin } from "@/components/platform/platform-login";
import { PlatformShell } from "@/components/platform/platform-shell";
import { BarChart } from "@/components/accounts/bar-chart";
import { METHOD, N, PLAN, Panel, Pill, Stat, fmtDay, sar, subState, type Stats, type TenantRow } from "@/components/platform/shared";
import { PLATFORM_BASE, platformGate } from "@/lib/platform";
import { supabaseServer } from "@/lib/supabase/server";
import { requestTime } from "@/lib/subscription";

export const metadata: Metadata = { title: "الاشتراكات · لوحة المطوّر", robots: { index: false, follow: false } };
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

async function Subscriptions() {
  await connection();
  const gate = await platformGate();
  if (gate.state !== "ok") return <PlatformLogin enrolled={gate.enrolled} />;
  const base = PLATFORM_BASE;
  const supabase = await supabaseServer();
  const [{ data: rows }, { data: stats }] = await Promise.all([supabase.rpc("platform_tenants"), supabase.rpc("platform_stats", { p_days: 30 })]);
  const now = requestTime();
  const list = ((rows ?? []) as TenantRow[]).map((t) => ({ t, s: subState(t, now) }));
  const s = stats as Stats | null;

  const soon = list.filter((r) => r.s.key === "soon").sort((a, b) => N(a.s.days) - N(b.s.days));
  const trial = list.filter((r) => r.s.key === "trial").sort((a, b) => N(a.s.days) - N(b.s.days));
  const paying = list.filter((r) => r.s.key === "active").sort((a, b) => N(a.s.days ?? 9999) - N(b.s.days ?? 9999));
  const stopped = list.filter((r) => r.s.key === "stopped");
  const upcoming = [...soon, ...paying].filter((r) => r.t.status === "active" && r.s.days !== null && N(r.s.days) <= 30);
  const renewals = upcoming.reduce((a, r) => a + N(r.t.price), 0);

  return (
    <PlatformShell base={base} active="subscriptions">
      <div>
        <h1 className="font-display text-3xl font-bold">الاشتراكات</h1>
        <p className="text-ink-3">مين في التجربة، ومين مشترك، وكم باقي له، ومين يحتاج تكلّمه.</p>
      </div>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="يحتاجون متابعة" value={String(soon.length)} hint="تجربة قربت تخلص أو اشتراك قرب ينتهي" tone={soon.length ? "warn" : undefined} />
        <Stat label="في التجربة" value={String(trial.length + soon.filter((r) => r.t.status === "trial").length)} />
        <Stat label="مشتركين" value={String(paying.length + soon.filter((r) => r.t.status === "active").length)} tone="good" />
        <Stat label="تجديدات متوقعة (30 يوم)" value={sar(renewals)} hint={`${upcoming.length} اشتراك`} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section base={base} title="قرب ينتهي، كلّمهم" items={soon} empty="ما فيه أحد قرّب ينتهي" />
        <Section base={base} title="خلص أو موقوف" items={stopped} empty="ما فيه" />
        <Section base={base} title="في التجربة" items={trial} empty="ما فيه أحد في التجربة" />
        <Section base={base} title="مشتركين" items={paying} empty="للحين ما فيه مشتركين" />
      </div>

      {s ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="الدخل الشهري (آخر 12 شهر)">
            <BarChart title="الدخل الشهري" labelEvery={2} bars={s.income_months.map((m) => ({ key: m.month, label: MONTHS[Number(m.month.slice(5)) - 1].slice(0, 8), value: N(m.income), tip: sar(N(m.income)) }))} />
          </Panel>
          <Panel title="آخر المدفوعات">
            {s.payments.length ? (
              <ul className="grid max-h-96 grid-cols-1 gap-2 overflow-y-auto text-sm">
                {s.payments.map((p, i) => (
                  <li key={i}>
                    <Link href={`${base}/tenants/${p.tenant_id}`} className="flex items-center gap-3 rounded-2xl bg-muted p-3 transition-colors hover:bg-sky-100">
                      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.tenant} · {PLAN[p.plan]}</p>
                        <p className="text-xs leading-relaxed text-ink-2">{METHOD[p.method] ?? p.method}{p.reference ? ` · ${p.reference}` : ""} · {fmtDay(p.at)} · لحد {fmtDay(p.until)}</p></div>
                      <span className="shrink-0 font-display font-bold">{sar(N(p.amount))}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-3">للحين ما فيه مدفوعات</p>}
          </Panel>
        </div>
      ) : null}
    </PlatformShell>
  );
}

type Item = { t: TenantRow; s: ReturnType<typeof subState> };

function Row({ base, t, s: st }: Item & { base: string }) {
  return (
    <li>
      <Link href={`${base}/tenants/${t.id}`} className="grid gap-2 rounded-2xl bg-muted p-3.5 transition-colors hover:bg-sky-100 sm:flex sm:items-center sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-bold leading-snug">{t.name}</p>
          <p className="text-sm leading-snug text-ink-2">{PLAN[t.plan]} · {sar(N(t.price))} / شهر · {t.city ?? "—"} · {N(t.orders)} طلب في 30 يوم</p>
        </div>
        <span className="justify-self-start"><Pill tone={st.tone}>{st.label}</Pill></span>
      </Link>
    </li>
  );
}

function Section({ base, title, items, empty }: { base: string; title: string; items: Item[]; empty: string }) {
  return (
    <Panel title={`${title} (${items.length})`}>
      {items.length ? <ul className="grid gap-2">{items.map((r) => <Row key={r.t.id} base={base} {...r} />)}</ul> : <p className="text-sm text-ink-3">{empty}</p>}
    </Panel>
  );
}

export default function SubscriptionsPage() {
  return <Suspense fallback={<PageSkeleton width="max-w-6xl" rows={5} />}><Subscriptions /></Suspense>;
}
