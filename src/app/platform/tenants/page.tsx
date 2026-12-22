import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { Notice, PageSkeleton } from "@/components/kit";
import { PlatformLogin } from "@/components/platform/platform-login";
import { PlatformShell } from "@/components/platform/platform-shell";
import { TenantsTable } from "@/components/platform/tenants-table";
import type { TenantRow } from "@/components/platform/shared";
import { PLATFORM_BASE, platformGate } from "@/lib/platform";
import { supabaseServer } from "@/lib/supabase/server";
import { requestTime } from "@/lib/subscription";

export const metadata: Metadata = { title: "التركات · لوحة المطوّر", robots: { index: false, follow: false } };

async function Tenants() {
  await connection();
  const gate = await platformGate();
  if (gate.state !== "ok") return <PlatformLogin enrolled={gate.enrolled} />;
  const base = PLATFORM_BASE;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("platform_tenants");
  return (
    <PlatformShell base={base} active="tenants">
      <div>
        <h1 className="font-display text-3xl font-bold">التركات</h1>
        <p className="text-ink-3">كل ترك مسجّل، واضغط على أي واحد وتشوف كل بياناته.</p>
      </div>
      {error ? <Notice tone="bad" role="alert">ما قدرنا نجيب التركات.</Notice>
        : <TenantsTable rows={(data ?? []) as TenantRow[]} base={base} now={requestTime()} />}
    </PlatformShell>
  );
}

export default function TenantsPage() {
  return <Suspense fallback={<PageSkeleton width="max-w-6xl" rows={5} />}><Tenants /></Suspense>;
}
