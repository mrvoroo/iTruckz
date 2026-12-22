import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { currentMember, homeFor } from "@/lib/session";
import { ROOT_DOMAIN } from "@/lib/env";

export const metadata: Metadata = { title: "سجّل عربتك" };

async function Gate() {
  const me = await currentMember();
  if (!me) redirect("/login");
  if (me.member) redirect(await homeFor(me.member.tenant.slug));
  return <SignupForm rootDomain={ROOT_DOMAIN.split(":")[0]} />;
}

export default function SignupPage() {
  return (
    <AuthShell help="signup" title="افتح عربتك" subtitle="كم سؤال وتبدأ تبيع.">
      <Suspense fallback={<div className="grid gap-4"><div className="skeleton h-56" /><div className="skeleton h-20" /><div className="skeleton h-20" /></div>}>
        <Gate />
      </Suspense>
    </AuthShell>
  );
}
