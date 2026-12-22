import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/kit";
import { notFound, redirect } from "next/navigation";
import { ManageShell } from "@/components/truck/manage-shell";
import { BankAccounts } from "@/components/orders/bank-accounts";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "الحسابات البنكية" };

async function Bank({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(me.member.role)) redirect(base || "/");
  const supabase = await supabaseServer();
  const { data } = await supabase.from("bank_accounts").select("id, label, account, is_default").order("label");
  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} help="bank" title="الحسابات البنكية" subtitle="إذا دفع العميل بالتحويل، المندوب يختار الحساب اللي انحوّل عليه.">
      <BankAccounts slug={slug} banks={(data ?? []).map((b) => ({ id: b.id, label: b.label, account: b.account, isDefault: b.is_default }))} />
    </ManageShell>
  );
}

export default function BankPage(props: PageProps<"/t/[slug]/bank">) {
  return (
    <Suspense fallback={<PageSkeleton rows={2} />}>
      <Bank params={props.params} />
    </Suspense>
  );
}
