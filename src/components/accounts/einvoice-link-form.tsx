"use client";

import { useState, useTransition } from "react";
import { Link2, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { linkEInvoice } from "@/app/t/[slug]/einvoice-actions";
import { einvoiceLinkSchema, firstError, normalizeNumber } from "@/lib/validation";
import { safely } from "@/lib/safely";
import { ErrorNote } from "@/components/error-note";

const SCHEMES = { CRN: "سجل تجاري", "700": "الرقم الموحّد (يبدأ بـ 700)", MOM: "رخصة بلدية", SAG: "رخصة استثمار" } as const;
const digits = (s: string, max: number) => normalizeNumber(s).replace(/\D/g, "").slice(0, max);

/** خطوة وحدة: بيانات العربة والرمز في نفس الشاشة */
export function EInvoiceLinkForm({ slug, city, sandbox }: { slug: string; city: string; sandbox: boolean }) {
  const [v, setV] = useState({ otp: "", idScheme: "CRN" as keyof typeof SCHEMES, sellerId: "", street: "", buildingNo: "", district: "", city, postalCode: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<typeof v>) => { setV((old) => ({ ...old, ...patch })); setError(null); };

  return (
    <form aria-label="ربط العربة بهيئة الزكاة" className="grid gap-5 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-line/70"
      onSubmit={(e) => {
        e.preventDefault();
        const p = einvoiceLinkSchema.safeParse(v);
        if (!p.success) return setError(firstError(p.error));
        start(async () => {
          const r = await safely(linkEInvoice(slug, p.data));
          // الرمز ينحرق مع أول محاولة، فنفضّيه ونخلي باقي البيانات
          if (r.error) { setV((old) => ({ ...old, otp: "" })); setError(r.error); }
        });
      }}>
      <div className="grid gap-1">
        <h2 className="font-display text-xl font-bold">اربط عربتك بالهيئة</h2>
        <p className="text-sm text-ink-2">مرة وحدة بس، وبعدها كل فاتورة ترسل لحالها.</p>
        {sandbox ? <p className="mt-1 w-fit rounded-full bg-warn-bg px-3 py-1 text-xs font-bold text-warn">بيئة تجربة، مو ربط رسمي</p> : null}
      </div>
      <fieldset disabled={pending} className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="z-scheme">نوع السجل</Label>
            <select id="z-scheme" value={v.idScheme} onChange={(e) => set({ idScheme: e.target.value as keyof typeof SCHEMES })}
              className="h-12 rounded-[14px] border border-input bg-card px-3 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/50">
              {Object.entries(SCHEMES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="z-id">رقمه</Label>
            <Input id="z-id" dir="ltr" inputMode="numeric" className="num" maxLength={30} value={v.sellerId} onChange={(e) => set({ sellerId: digits(e.target.value, 30) })} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="z-building">رقم المبنى (4 أرقام)</Label>
            <Input id="z-building" dir="ltr" inputMode="numeric" className="num" value={v.buildingNo} onChange={(e) => set({ buildingNo: digits(e.target.value, 4) })} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="z-postal">الرمز البريدي (5 أرقام)</Label>
            <Input id="z-postal" dir="ltr" inputMode="numeric" className="num" value={v.postalCode} onChange={(e) => set({ postalCode: digits(e.target.value, 5) })} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="z-street">الشارع</Label>
            <Input id="z-street" maxLength={127} value={v.street} onChange={(e) => set({ street: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="z-district">الحي</Label>
            <Input id="z-district" maxLength={127} value={v.district} onChange={(e) => set({ district: e.target.value })} />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="z-city">المدينة</Label>
            <Input id="z-city" maxLength={127} value={v.city} onChange={(e) => set({ city: e.target.value })} />
          </div>
        </div>
        <p className="-mt-2 text-xs text-ink-3">خذ العنوان من «العنوان الوطني» المسجل باسم المنشأة.</p>
        <div className="grid gap-2 rounded-2xl bg-sky-50 p-4">
          <Label htmlFor="z-otp" className="text-base">اكتب الرمز من «فاتورة»</Label>
          <Input id="z-otp" dir="ltr" inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" value={v.otp} aria-describedby="z-otp-help"
            onChange={(e) => set({ otp: digits(e.target.value, 6) })} className="num h-14 bg-card text-center text-2xl font-bold tracking-[0.4em]" />
          <p id="z-otp-help" className="text-sm text-ink-2">ادخل منصة «فاتورة» بحساب المنشأة، وطلّع رمز لربط جهاز جديد. الرمز 6 أرقام وصالح ساعة.</p>
        </div>
      </fieldset>
      <Button type="submit" size="xl" disabled={pending || v.otp.length !== 6}>
        {pending ? <LoaderCircle className="animate-spin" /> : <Link2 />} {pending ? "نربط عربتك… لا تقفل الصفحة" : "اربط الحين"}
      </Button>
      {error ? <ErrorNote text={error} /> : null}
    </form>
  );
}
