"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CircleAlert, LoaderCircle, Mail } from "lucide-react";
import { Notice } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { sendCode, verifyCode } from "@/app/login/actions";

const step = {
  initial: { opacity: 0, x: -16 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: 16 },
  transition: { duration: 0.18 },
};

// دخول المالك: إيميل ← كود من 6 أرقام. بدون كلمة مرور.
export function EmailOtpForm({ next, initialError }: { next?: string; initialError?: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [pending, start] = useTransition();

  const send = () =>
    start(async () => {
      setError(null);
      const r = await sendCode(email, next);
      if (r.error) setError(r.error);
      else setSent(true);
    });

  const verify = (token: string) =>
    start(async () => {
      setError(null);
      const r = await verifyCode(email, token, next);
      if (r?.error) {
        setError(r.error);
        setCode("");
      }
    });

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!sent ? (
        <motion.form
          key="email"
          {...step}
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="email" className="text-base">إيميلك</Label>
            <Input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              placeholder="name@example.com"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!error}
            />
          </div>
          {error ? <Notice tone="bad" icon={CircleAlert} role="alert">{error}</Notice> : null}
          <Button type="submit" size="xl" disabled={pending || !email}>
            {pending ? <LoaderCircle className="animate-spin" /> : <Mail />}
            أرسل لي رابط الدخول
          </Button>
        </motion.form>
      ) : (
        <motion.div key="code" {...step} className="grid gap-4">
          <div className="flex items-start gap-3 rounded-2xl bg-sky-50 p-4">
            <Mail className="mt-0.5 size-5 shrink-0 text-sky-700" />
            <p className="text-ink-2">
              أرسلنا إيميل على <b dir="ltr" className="font-semibold">{email}</b>. افتحه من نفس هذا الجهاز واضغط زر الدخول.
            </p>
          </div>
          <p className="text-center text-sm text-ink-3">أو اكتب الكود إذا وصلك</p>
          <div dir="ltr" className="flex justify-center">
            <InputOTP
              maxLength={6}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={setCode}
              onComplete={verify}
              disabled={pending}
              aria-label="كود الدخول"
            >
              <InputOTPGroup>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot key={i} index={i} aria-invalid={!!error} />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </div>
          {pending ? (
            <p className="flex items-center justify-center gap-2 text-ink-3"><LoaderCircle className="size-4 animate-spin" /> نتأكد…</p>
          ) : null}
          {error ? <Notice tone="bad" icon={CircleAlert} role="alert">{error}</Notice> : null}
          <div className="flex items-center justify-between text-sm [&>button]:min-h-12">
            <button type="button" className="inline-flex items-center gap-1 font-semibold text-sky-700" onClick={() => { setSent(false); setCode(""); setError(null); }}>
              <ArrowRight className="size-4" /> غيّر الإيميل
            </button>
            <button type="button" className="font-semibold text-sky-700 disabled:opacity-50" disabled={pending} onClick={send}>
              أرسل إيميل جديد
            </button>
          </div>
          <p className="text-center text-xs text-ink-3">ما وصلك؟ شيّك على مجلد الرسائل غير المرغوبة (Spam)</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
