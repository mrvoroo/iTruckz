"use client";

import { useState, useTransition } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveSettings } from "@/app/t/[slug]/accounts-actions";
import { SAUDI_CITIES, VAT_RE, normalizeNumber } from "@/lib/validation";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

export function SettingsForm({ slug, name: initialName, vatNumber: initialVat, city: initialCity }: { slug: string; name: string; vatNumber: string; city: string }) {
  const [name, setName] = useState(initialName);
  const [city, setCity] = useState(initialCity);
  const [vat, setVat] = useState(initialVat);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const vatOk = vat === "" || VAT_RE.test(vat);

  return (
    <form className="grid gap-5 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-line/70"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null); setSaved(false);
          const r = await safely(saveSettings(slug, { name, city: city || null, vatNumber: vat }));
          if (r.error) setError(r.error); else setSaved(true);
        });
      }}>
      <div className="grid gap-2">
        <Label htmlFor="s-name" className="text-base">اسم العربة</Label>
        <Input id="s-name" value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} maxLength={80} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="s-city" className="text-base">المدينة</Label>
        <select id="s-city" value={city} onChange={(e) => { setCity(e.target.value); setSaved(false); }}
          className="h-12 rounded-[14px] border border-input bg-card px-3 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/50">
          <option value="">ما هي محددة</option>
          {SAUDI_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="s-vat" className="text-base">الرقم الضريبي (اختياري)</Label>
        <Input id="s-vat" dir="ltr" inputMode="numeric" value={vat} maxLength={15} placeholder="3xxxxxxxxxxxxx3" className="num tracking-wider"
          onChange={(e) => { setVat(normalizeNumber(e.target.value).replace(/\./g, "").slice(0, 15)); setSaved(false); }} aria-invalid={!vatOk} />
        <p className={vatOk ? "text-xs text-ink-3" : "text-xs font-semibold text-bad"}>
          {vatOk ? "إذا كتبته يصير الإيصال «فاتورة ضريبية مبسّطة» عليها رمز QR لهيئة الزكاة، والضريبة تنخصم من صافي الربح." : "الرقم الضريبي 15 رقم يبدأ وينتهي بـ 3"}
        </p>
      </div>
      <Button type="submit" size="xl" disabled={pending || !vatOk || name.trim().length < 2}>
        {pending ? <LoaderCircle className="animate-spin" /> : saved ? <Check /> : null} {saved ? "انحفظ" : "حفظ"}
      </Button>
      {error ? <ErrorNote text={error} /> : null}
    </form>
  );
}
