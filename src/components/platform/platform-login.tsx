"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, LoaderCircle, MailCheck, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { sendPlatformLink, startTotp, verifyTotp } from "@/app/platform/auth-actions";

// شاشة دخول المطوّر: إيميل ← رابط ← كود تطبيق المصادقة (Google Authenticator أو Microsoft Authenticator)
export function PlatformLogin({ step, enrolled }: { step: "login" | "mfa"; enrolled?: boolean }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-950 to-sky-950 p-5">
      <section className="grid w-full max-w-sm gap-5 rounded-3xl bg-card p-6 shadow-2xl">
        <div className="grid justify-items-center gap-2 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-sky-800 text-white"><ShieldCheck className="size-7" /></span>
          <h1 className="font-display text-xl font-bold">دخول آمن</h1>
          <p className="text-sm text-ink-3">{step === "login" ? "الخطوة 1 من 2: الإيميل" : "الخطوة 2 من 2: تطبيق المصادقة"}</p>
        </div>
        {step === "login" ? <EmailStep /> : enrolled ? <CodeStep /> : <EnrollStep />}
      </section>
    </main>
  );
}

function EmailStep() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (sent) {
    return (
      <div className="grid justify-items-center gap-2 rounded-2xl bg-sky-50 p-4 text-center">
        <MailCheck className="size-8 text-sky-700" />
        <p className="font-semibold">لو الإيميل مسجّل، هيوصلك رابط دخول.</p>
        <p className="text-sm text-ink-3">افتحه من نفس المتصفح ده.</p>
      </div>
    );
  }
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); start(async () => { setError(null); const r = await sendPlatformLink(email); if (r.error) setError(r.error); else setSent(true); }); }}>
      <Input type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" aria-label="الإيميل" />
      <Button type="submit" size="xl" disabled={pending || !email.includes("@")}>{pending ? <LoaderCircle className="animate-spin" /> : null} ابعت رابط الدخول</Button>
      {error ? <p role="alert" className="text-center text-sm font-semibold text-bad">{error}</p> : null}
    </form>
  );
}

function CodeField({ onSubmit, pending, error }: { onSubmit: (code: string) => void; pending: boolean; error: string | null }) {
  const [code, setCode] = useState("");
  return (
    <div className="grid justify-items-center gap-3">
      <div dir="ltr">
        <InputOTP maxLength={6} inputMode="numeric" autoComplete="one-time-code" autoFocus value={code}
          onChange={(v) => { setCode(v); if (v.length === 6) onSubmit(v); }}>
          <InputOTPGroup>{[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} aria-invalid={!!error} />)}</InputOTPGroup>
        </InputOTP>
      </div>
      {pending ? <p className="flex items-center gap-2 text-sm text-ink-3"><LoaderCircle className="size-4 animate-spin" /> بنتأكد…</p> : null}
      {error ? <p role="alert" className="text-center text-sm font-semibold text-bad">{error}</p> : null}
    </div>
  );
}

function CodeStep() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-3 text-center">
      <p className="flex items-center justify-center gap-2 text-sm text-ink-2"><KeyRound className="size-4" /> اكتب الكود اللي في تطبيق المصادقة</p>
      <CodeField pending={pending} error={error} onSubmit={(c) => start(async () => { setError(null); const r = await verifyTotp(c); if (r.error) setError(r.error); })} />
    </div>
  );
}

function EnrollStep() {
  const [setup, setSetup] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!setup) {
    return (
      <div className="grid gap-3 text-center">
        <p className="text-sm leading-relaxed text-ink-2">
          أول مرة: هتربط تطبيق مصادقة على جوالك (Google Authenticator أو Microsoft Authenticator).
          بعد كده كل دخول محتاج الكود اللي فيه، حتى لو حد وصل لإيميلك.
        </p>
        <Button size="xl" disabled={pending} onClick={() => start(async () => {
          setError(null);
          const r = await startTotp();
          if (r.error || !r.factorId) setError(r.error ?? "حصلت مشكلة");
          else setSetup({ factorId: r.factorId, qr: r.qr!, secret: r.secret! });
        })}>
          {pending ? <LoaderCircle className="animate-spin" /> : <Smartphone />} اربط التطبيق
        </Button>
        {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
      </div>
    );
  }
  return (
    <div className="grid justify-items-center gap-3 text-center">
      <p className="text-sm text-ink-2">صوّر الكود من التطبيق، وبعدين اكتب الـ 6 أرقام.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- QR جاي من Supabase كـ data URL */}
      <img src={setup.qr} alt="رمز ربط تطبيق المصادقة" className="size-48 rounded-xl bg-white p-2 shadow-sm" />
      <button type="button" onClick={() => navigator.clipboard?.writeText(setup.secret)} className="flex items-center gap-1.5 text-xs text-ink-3" dir="ltr">
        <Copy className="size-3.5" /> <span className="num break-all">{setup.secret}</span>
      </button>
      <CodeField pending={pending} error={error}
        onSubmit={(c) => start(async () => { setError(null); const r = await verifyTotp(c, setup.factorId); if (r.error) setError(r.error); })} />
    </div>
  );
}
