import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { EmailOtpForm } from "@/components/auth/email-otp-form";
import { currentMember, baseFor } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "دخول صاحب العربة" };

// دخول المالك أو الأدمن بالإيميل من رابط العربة (حتى على جهاز مربوط)
async function Gate({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (me?.member?.tenant.slug === slug) redirect(base || "/");
  return <EmailOtpForm next={base || "/"} />;
}

export default function TruckOwnerLogin(props: PageProps<"/t/[slug]/login">) {
  return (
    <AuthShell help="login" title="دخول صاحب العربة" subtitle="نرسل لك رابط الدخول على إيميلك.">
      <Suspense fallback={<div className="grid gap-4"><div className="skeleton h-20" /><div className="skeleton h-14" /></div>}>
        <Gate params={props.params} />
      </Suspense>
    </AuthShell>
  );
}
