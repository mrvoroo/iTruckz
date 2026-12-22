"use client";

import { useState, useTransition } from "react";
import { Landmark, LoaderCircle, Plus, Trash2, X } from "lucide-react";
import { Badge, IconTile } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteBankAccount, saveBankAccount } from "@/app/t/[slug]/order-actions";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

export type Bank = { id: string; label: string; account: string; isDefault: boolean };

// الحسابات اللي العملاء بيحوّلوا عليها. المندوب يختار منها وقت الدفع بالتحويل.
export function BankAccounts({ slug, banks }: { slug: string; banks: Bank[] }) {
  const [adding, setAdding] = useState(banks.length === 0);
  const [label, setLabel] = useState("");
  const [account, setAccount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="grid gap-4">
      <ul className="grid gap-3 [&>li]:min-w-0">
        {banks.map((b) => (
          <li key={b.id} className="flex items-center gap-3 rounded-[var(--radius-card)] bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line/70">
            <IconTile icon={Landmark} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 font-semibold">{b.label}{b.isDefault ? <Badge className="py-0.5">الأساسي</Badge> : null}</p>
              <p dir="ltr" className="num truncate text-end text-sm text-ink-3">{b.account}</p>
            </div>
            <Button size="icon" variant="ghost" aria-label={`احذف ${b.label}`} disabled={pending}
              onClick={() => start(async () => { const r = await safely(deleteBankAccount(slug, b.id)); setError(r.error ?? null); })}>
              <Trash2 className="text-bad" />
            </Button>
          </li>
        ))}
      </ul>
      {adding ? (
        <form className="grid gap-4 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-2 ring-sky-200"
          onSubmit={(e) => { e.preventDefault(); start(async () => { setError(null); const r = await safely(saveBankAccount(slug, { label, account })); if (r.error) setError(r.error); else { setAdding(false); setLabel(""); setAccount(""); } }); }}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">حساب جديد</h2>
            {banks.length ? <Button type="button" size="icon" variant="ghost" aria-label="إلغاء" onClick={() => setAdding(false)}><X /></Button> : null}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="b-label" className="text-base">اسم البنك</Label>
            <Input id="b-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="مثلاً: الراجحي" maxLength={40} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="b-acc" className="text-base">رقم الحساب أو الآيبان</Label>
            <Input id="b-acc" dir="ltr" value={account} onChange={(e) => setAccount(e.target.value.toUpperCase())} placeholder="SA00 0000 0000 0000 0000 0000" maxLength={40} />
          </div>
          <Button type="submit" size="lg" disabled={pending || !label.trim() || account.trim().length < 4}>
            {pending ? <LoaderCircle className="animate-spin" /> : null} حفظ
          </Button>
        </form>
      ) : (
        <Button size="xl" onClick={() => setAdding(true)}><Plus /> أضف حساب</Button>
      )}
      {error ? <ErrorNote text={error} /> : null}
    </div>
  );
}
