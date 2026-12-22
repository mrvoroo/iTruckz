import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { EmailOtpForm } from "@/components/auth/email-otp-form";
import { landing } from "@/lib/session";

export const metadata: Metadata = { title: "تسجيل الدخول" };

async function Gate({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const to = await landing(next);
  if (to) redirect(to);
  const linkError = sp.error === "link" ? "رابط الدخول انتهى أو انفتح من جهاز ثاني. اطلب إيميل جديد من نفس الجهاز." : undefined;
  return <EmailOtpForm next={next} initialError={linkError} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <AuthShell
      help="login"
      title="يا هلا"
      subtitle="ادخل أو سجّل عربتك بالإيميل، بدون كلمة مرور."
      footer={<>موظف؟ افتح رابط عربتك من جهاز العربة. <Link href="/">عن iTruckz</Link></>}
    >
      <Suspense fallback={<div className="grid gap-4"><div className="skeleton h-20" /><div className="skeleton h-14" /></div>}>
        <Gate searchParams={props.searchParams} />
      </Suspense>
    </AuthShell>
  );
}
