import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ManageShell } from "@/components/truck/manage-shell";
import { SettingsForm } from "@/components/accounts/settings-form";
import { EInvoiceCard } from "@/components/accounts/einvoice-card";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "بيانات الفاتورة" };

async function Settings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (me.member.role !== "owner") redirect(base || "/");
  const supabase = await supabaseServer();
  const { data: t } = await supabase.from("tenants").select("name, vat_number, city").eq("id", me.member.tenant.id).single();

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} title="بيانات العربة والفاتورة" subtitle="الاسم اللي بيظهر في الإيصال، والرقم الضريبي لو العربة مسجلة في ضريبة القيمة المضافة.">
      <SettingsForm slug={slug} name={t?.name ?? me.member.tenant.name} vatNumber={t?.vat_number ?? ""} city={t?.city ?? ""} />
      {t?.vat_number ? <EInvoiceCard tenantId={me.member.tenant.id} /> : null}
    </ManageShell>
  );
}

export default function SettingsPage(props: PageProps<"/t/[slug]/settings">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Settings params={props.params} />
    </Suspense>
  );
}
