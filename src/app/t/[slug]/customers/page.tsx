import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Notice, PageSkeleton } from "@/components/kit";
import { ManageShell } from "@/components/truck/manage-shell";
import { CustomerList } from "@/components/truck/customer-list";
import { findCustomers } from "../customer-actions";
import { currentMember, baseFor } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "العملاء" };

async function Customers({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (me.member.role !== "owner") redirect(base || "/");
  const { rows, error } = await findCustomers(slug, "");

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} help="customers" title="العملاء" subtitle="دوّر على عميل، وامسح بياناته إذا طلب منك.">
      {rows ? <CustomerList slug={slug} initial={rows} /> : <Notice tone="bad" role="alert">{error}</Notice>}
    </ManageShell>
  );
}

export default function CustomersPage(props: PageProps<"/t/[slug]/customers">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customers params={props.params} />
    </Suspense>
  );
}
