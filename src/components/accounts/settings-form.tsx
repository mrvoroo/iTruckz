"use client";

import { useState, useTransition } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveSettings } from "@/app/t/[slug]/accounts-actions";
import { VAT_RE, normalizeNumber } from "@/lib/validation";

export function SettingsForm({ slug, name: initialName, vatNumber: initialVat }: { slug: string; name: string; vatNumber: string }) {
  const [name, setName] = useState(initialName);
  const [vat, setVat] = useState(initialVat);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const vatOk = vat === "" || VAT_RE.test(vat);

  return (
    <form className="grid gap-5 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null); setSaved(false);
          const r = await saveSettings(slug, { name, vatNumber: vat });
          if (r.error) setError(r.error); else setSaved(true);
        });
      }}>
      <div className="grid gap-2">
        <Label htmlFor="s-name" className="text-base">اسم العربة</Label>
        <Input id="s-name" value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} maxLength={80} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="s-vat" className="text-base">الرقم الضريبي (اختياري)</Label>
        <Input id="s-vat" dir="ltr" inputMode="numeric" value={vat} maxLength={15} placeholder="3xxxxxxxxxxxxx3" className="num tracking-wider"
          onChange={(e) => { setVat(normalizeNumber(e.target.value).replace(/\./g, "").slice(0, 15)); setSaved(false); }} aria-invalid={!vatOk} />
        <p className={vatOk ? "text-xs text-ink-3" : "text-xs font-semibold text-bad"}>
          {vatOk ? "لو كتبته: الإيصال يبقى «فاتورة ضريبية مبسّطة» عليها رمز QR لهيئة الزكاة، والضريبة تتطرح من صافي الربح." : "الرقم الضريبي 15 رقم يبدأ وينتهي بـ 3"}
        </p>
      </div>
      <Button type="submit" size="xl" disabled={pending || !vatOk || name.trim().length < 2}>
        {pending ? <LoaderCircle className="animate-spin" /> : saved ? <Check /> : null} {saved ? "اتحفظ" : "حفظ"}
      </Button>
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </form>
  );
}
