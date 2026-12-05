import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { EmailOtpForm } from "@/components/auth/email-otp-form";
import { PinLogin } from "@/components/truck/pin-login";
import { currentDevice, deviceStaff, tenantIdBySlug } from "@/lib/device";

/** دخول العربة: لو الجهاز مربوط تظهر أسماء الموظفين، وإلا دخول المالك بالإيميل */
export async function TruckLogin({ slug, base }: { slug: string; base: string }) {
  const device = await currentDevice();
  const tenantId = device ? await tenantIdBySlug(slug) : null;
  if (device && tenantId === device.tenantId) {
    const staff = await deviceStaff(device);
    return (
      <AuthShell title="دخول الموظفين" subtitle={device.name} footer={<OwnerLink base={base} />}>
        <PinLogin slug={slug} staff={staff} />
      </AuthShell>
    );
  }
  return (
    <AuthShell title="دخول صاحب العربة" subtitle={<span dir="ltr">{slug}</span>} footer="موظف؟ ادخل من جهاز العربة المربوط.">
      <EmailOtpForm next={base || "/"} />
    </AuthShell>
  );
}

function OwnerLink({ base }: { base: string }) {
  return <Link className="font-semibold text-sky-700" href={`${base}/login`}>دخول المالك بالإيميل</Link>;
}

