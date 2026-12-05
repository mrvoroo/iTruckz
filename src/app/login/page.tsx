import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { EmailOtpForm } from "@/components/auth/email-otp-form";
import { currentMember, homeFor } from "@/lib/session";

export const metadata: Metadata = { title: "تسجيل الدخول" };

async function Gate({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const me = await currentMember();
  if (me?.member) redirect(await homeFor(me.member.tenant.slug));
  if (me) redirect("/signup");
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const linkError = sp.error === "link" ? "رابط الدخول انتهى أو اتفتح من جهاز ثاني. اطلب إيميل جديد من نفس الجهاز." : undefined;
  return <EmailOtpForm next={next} initialError={linkError} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <AuthShell
      title="أهلاً بيك"
      subtitle="ادخل أو سجّل عربتك بالإيميل، من غير كلمة مرور."
      footer={<>موظف؟ افتح رابط عربتك من جهاز العربة. <Link className="font-semibold text-sky-700" href="/">عن iTruckz</Link></>}
    >
      <Suspense fallback={<div className="h-40" />}>
        <Gate searchParams={props.searchParams} />
      </Suspense>
    </AuthShell>
  );
}
