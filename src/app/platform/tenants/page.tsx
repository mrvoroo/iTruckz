import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PlatformLogin } from "@/components/platform/platform-login";
import { PlatformShell } from "@/components/platform/platform-shell";
import { TenantsTable } from "@/components/platform/tenants-table";
import type { TenantRow } from "@/components/platform/shared";
import { platformBase, platformGate } from "@/lib/platform";
import { supabaseServer } from "@/lib/supabase/server";
import { requestTime } from "@/lib/subscription";

export const metadata: Metadata = { title: "التركات · لوحة المطوّر", robots: { index: false, follow: false } };

async function Tenants() {
  await connection();
  const gate = await platformGate();
  if (gate.state !== "ok") return <PlatformLogin step={gate.state} enrolled={gate.state === "mfa" ? gate.enrolled : undefined} />;
  const base = platformBase()!;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("platform_tenants");
  return (
    <PlatformShell base={base} active="tenants">
      <div>
        <h1 className="font-display text-2xl font-bold">التركات</h1>
        <p className="text-sm text-ink-3">كل ترك مسجّل، ودوس على أي واحد تشوف كل بياناته.</p>
      </div>
      {error ? <p className="rounded-2xl bg-bad-bg p-4 font-semibold text-bad">ما قدرناش نجيب التركات.</p>
        : <TenantsTable rows={(data ?? []) as TenantRow[]} base={base} now={requestTime()} />}
    </PlatformShell>
  );
}

export default function TenantsPage() {
  return <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}><Tenants /></Suspense>;
}
