"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, LoaderCircle, Smartphone } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { startTotp, verifyTotp } from "@/app/platform/auth-actions";
import { ErrorNote } from "@/components/error-note";

// الخطوة التانية لدخول المطوّر (بعد صفحة الدخول العادية): كود تطبيق المصادقة (Google Authenticator أو Microsoft Authenticator)
export function PlatformLogin({ enrolled }: { enrolled: boolean }) {
  return (
    <AuthShell title="دخول آمن" subtitle="الخطوة 2 من 2: تطبيق المصادقة">
      {enrolled ? <CodeStep /> : <EnrollStep />}
    </AuthShell>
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
        <p className="text-start leading-relaxed text-ink-2">
          أول مرة: بتربط تطبيق مصادقة على جوالك (Google Authenticator أو Microsoft Authenticator).
          بعدها كل دخول يحتاج الكود اللي فيه، حتى لو أحد وصل لإيميلك.
        </p>
        <Button size="xl" disabled={pending} onClick={() => start(async () => {
          setError(null);
          const r = await startTotp();
          if (r.error || !r.factorId) setError(r.error ?? "صارت مشكلة");
          else setSetup({ factorId: r.factorId, qr: r.qr!, secret: r.secret! });
        })}>
          {pending ? <LoaderCircle className="animate-spin" /> : <Smartphone />} اربط التطبيق
        </Button>
        {error ? <ErrorNote text={error} /> : null}
      </div>
    );
  }
  return (
    <div className="grid justify-items-center gap-3 text-center">
      <p className="text-sm text-ink-2">صوّر الكود من التطبيق، وبعدين اكتب الـ 6 أرقام.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- QR جاي من Supabase كـ data URL */}
      <img src={setup.qr} alt="رمز ربط تطبيق المصادقة" className="size-48 rounded-xl bg-white p-2 shadow-sm" />
      <button type="button" onClick={() => navigator.clipboard?.writeText(setup.secret)} className="flex min-h-12 items-center gap-1.5 text-sm text-ink-3" dir="ltr">
        <Copy className="size-3.5" /> <span className="num break-all">{setup.secret}</span>
      </button>
      <CodeField pending={pending} error={error}
        onSubmit={(c) => start(async () => { setError(null); const r = await verifyTotp(c, setup.factorId); if (r.error) setError(r.error); })} />
    </div>
  );
}
