"use client";

import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Choice, Notice } from "@/components/kit";
import { useOnline } from "@/hooks/use-offline";
import { approveDiscount, type ActionResult } from "@/app/t/[slug]/order-actions";
import { discountOf, exact, sar, toHalalas, withinLimit, type DiscountKind } from "@/lib/halalas";
import { normalizeNumber, type Discount } from "@/lib/validation";
import { ErrorNote } from "@/components/error-note";

/** limit = أقصى نسبة لهذا الموظف. manager: بدون حد. approvers: المدراء اللي لهم رمز */
export type DiscountRules = { limit: number; manager: boolean; approvers: { id: string; name: string }[] };

const REASONS = ["عميل دائم", "تأخّر الطلب", "عرض اليوم", "غلط في الطلب"];

/** خصم بنسبة أو مبلغ وسبب. فوق حد الموظف: رمز مدير، وبدون نت ما ينفع */
export function DiscountSheet({ slug, orderId, subtotal, rules, submitLabel, onApply, onClose }: {
  slug: string; orderId: string; subtotal: number; rules: DiscountRules; submitLabel: string;
  /** approvedMax = المبلغ اللي المدير وافق عليه بالهللة، وnull لو ما احتاج */
  onApply: (d: Discount, approvedMax: number | null) => Promise<ActionResult | void> | void; onClose: () => void;
}) {
  const [kind, setKind] = useState<DiscountKind>("percent");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [approver, setApprover] = useState<string | null>(rules.approvers.length === 1 ? rules.approvers[0].id : null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const online = useOnline();
  const off = discountOf(subtotal, kind, value);
  const tooBig = off > subtotal;
  const needsPin = off > 0 && !tooBig && !rules.manager && !withinLimit(subtotal, off, rules.limit);
  const blocked = needsPin && (!online || rules.approvers.length === 0);
  const quick = kind === "percent" ? ["5", "10", "15", "100"] : ["1", "2", "5", "10"];

  const submit = () => start(async () => {
    setError(null);
    const d: Discount = { kind, value: exact(toHalalas(value)), reason: reason.trim() };
    if (needsPin) {
      const r = await approveDiscount(slug, { orderId, kind, value: d.value, maxAmount: exact(off), approverId: approver ?? "", pin }).catch(() => ({ error: "النت ضعيف. جرّب مرة ثانية" }));
      if (r.error) { setError(r.error); setPin(""); return; }
    }
    const r = await onApply(d, needsPin ? off : null);
    if (r?.error) setError(r.error);
  });

  return (
    <Sheet title="خصم" onClose={onClose} footer={
      <div className="grid gap-2">
      {error ? <ErrorNote text={error} /> : null}
      <Button type="submit" form="discount" size="xl" className="w-full" disabled={pending || off <= 0 || tooBig || !reason.trim() || blocked || (needsPin && (!approver || pin.length !== 4))}>
        {pending ? <LoaderCircle className="animate-spin" /> : null} {submitLabel}
      </Button>
      </div>
    }>
      <form id="discount" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="نوع الخصم">
          <Choice on={kind === "percent"} className="rounded-2xl" onClick={() => { setKind("percent"); setValue(""); }}>نسبة %</Choice>
          <Choice on={kind === "amount"} className="rounded-2xl" onClick={() => { setKind("amount"); setValue(""); }}>مبلغ ر.س</Choice>
        </div>
        <div className="flex gap-2">
          <Input dir="ltr" inputMode="decimal" value={value} onChange={(e) => setValue(normalizeNumber(e.target.value))} placeholder="0" aria-label={kind === "percent" ? "نسبة الخصم" : "مبلغ الخصم"} className="num h-14 w-22 text-center font-display text-2xl font-bold" />
          <div className="grid flex-1 grid-cols-4 gap-1.5">
            {quick.map((q) => <Choice key={q} on={value === q} className="min-h-14 rounded-2xl px-1" onClick={() => setValue(q)}>{q === "100" ? "مجاني" : <span className="num">{q}{kind === "percent" ? "%" : ""}</span>}</Choice>)}
          </div>
        </div>
        <p className="flex items-baseline justify-between rounded-2xl bg-muted px-4 py-3 font-semibold" role="status">
          {tooBig ? <span className="text-bad">الخصم أكبر من الطلب</span> : (
            <><span className="text-ink-2">{off > 0 ? <>بعد الخصم · <s className="num text-ink-3">{sar(subtotal)}</s></> : "الطلب"}</span>
              <span className="font-display text-2xl font-bold">{off === subtotal && off > 0 ? "مجاني" : <><span className="num">{sar(subtotal - off)}</span> ر.س</>}</span></>
          )}
        </p>
        <div className="grid gap-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="ليش الخصم؟ (لازم)" aria-label="سبب الخصم" />
          <div className="flex flex-wrap gap-2">{REASONS.map((r) => <Choice key={r} on={reason === r} onClick={() => setReason(r)}>{r}</Choice>)}</div>
        </div>
        {needsPin ? (
          blocked ? (
            <Notice tone="warn" icon={CircleAlert} role="alert">
              {online ? "الخصم أكبر من حدّك، وما فيه مدير له رمز. صاحب العربة يقدر يسويه من جواله." : <>بدون نت حدّك <span className="num">{rules.limit}%</span>. أكثر من كذا يحتاج رمز المدير والنت.</>}
            </Notice>
          ) : (
            <div className="grid gap-3 rounded-2xl border-2 border-line p-4">
              <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-5 text-sky-700" /> {off === subtotal ? "المجاني يحتاج موافقة المدير" : <>أكبر من حدّك (<span className="num">{rules.limit}%</span>). خل المدير يوافق</>}</p>
              {rules.approvers.length > 1 ? (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="المدير">{rules.approvers.map((a) => <Choice key={a.id} on={approver === a.id} onClick={() => setApprover(a.id)}>{a.name}</Choice>)}</div>
              ) : null}
              <Input dir="ltr" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(normalizeNumber(e.target.value).replace(/\D/g, ""))}
                placeholder="••••" aria-label={`رمز ${rules.approvers.find((a) => a.id === approver)?.name ?? "المدير"}`} className="num h-14 text-center text-2xl tracking-[0.5em]" />
            </div>
          )
        ) : null}
      </form>
    </Sheet>
  );
}
