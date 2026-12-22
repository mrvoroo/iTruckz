"use client";

import { Banknote, CreditCard, Landmark, Split, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Choice, Notice } from "@/components/kit";
import { exact, notesFor, sar, toHalalas } from "@/lib/halalas";
import { normalizeNumber, type PaymentPart } from "@/lib/validation";
import { PAYMENT_LABEL } from "./labels";

export type BankAccount = { id: string; label: string; isDefault: boolean };
type Method = PaymentPart["method"];
const METHODS: { key: Method; icon: LucideIcon }[] = [{ key: "cash", icon: Banknote }, { key: "card", icon: CreditCard }, { key: "transfer", icon: Landmark }];

export type Pay = { methods: Method[]; split: boolean; amounts: Partial<Record<Method, string>>; bankId: string | null; given: string };

export const startPay = (banks: BankAccount[], method: Method | null = null): Pay => ({
  methods: method ? [method] : [], split: false, amounts: {}, bankId: banks.find((b) => b.isDefault)?.id ?? banks[0]?.id ?? null, given: "",
});

/** أجزاء الدفع بالهللة. آخر طريقة تاخذ الباقي، فالمجموع دايماً = الإجمالي. null = ناقص شي */
export function payParts(pay: Pay, total: number): { method: Method; amount: number }[] | null {
  if (pay.methods.length === 0 || (pay.split && pay.methods.length < 2)) return null;
  if (pay.methods.includes("transfer") && !pay.bankId) return null;
  const first = pay.methods.slice(0, -1).map((method) => ({ method, amount: toHalalas(pay.amounts[method] ?? "") }));
  const rest = total - first.reduce((s, p) => s + p.amount, 0);
  const parts = [...first, { method: pay.methods[pay.methods.length - 1], amount: rest }];
  return parts.every((p) => p.amount > 0) ? parts : null;
}

/** للإرسال: كل جزء برقم ثابت، فلو الرد ضاع وداس مرة ثانية ما يتسجل مرتين */
export const toParts = (pay: Pay, total: number, idOf: (key: string) => string): PaymentPart[] | null =>
  payParts(pay, total)?.map((p) => {
    const bankAccountId = p.method === "transfer" ? pay.bankId : null;
    const amount = exact(p.amount);
    return { id: idOf(`${p.method}:${bankAccountId ?? ""}:${amount}:${pay.methods.length}`), method: p.method, amount, bankAccountId };
  }) ?? null;

/** طريقة الدفع، والتقسيم، والباقي للعميل. later = فيه «بعدين» (شاشة الطلب). extra = زر جنب «قسّم الدفع» */
export function PayFields({ total, pay, onChange, banks, later, extra }: { total: number; pay: Pay; onChange: (p: Pay) => void; banks: BankAccount[]; later?: boolean; extra?: ReactNode }) {
  const parts = payParts(pay, total);
  const last = pay.methods[pay.methods.length - 1];
  const cashDue = parts?.find((p) => p.method === "cash")?.amount ?? 0;
  const given = toHalalas(pay.given);
  const pick = (m: Method) => {
    if (!pay.split) return onChange({ ...pay, methods: [m], given: "" });
    onChange({ ...pay, methods: pay.methods.includes(m) ? pay.methods.filter((x) => x !== m) : [...pay.methods, m] });
  };
  return (
    <div className="grid gap-3">
      <div className={cn("grid gap-2", later && !pay.split ? "grid-cols-4" : "grid-cols-3")} role={pay.split ? "group" : "radiogroup"} aria-label="طريقة الدفع">
        {later && !pay.split ? <Choice on={pay.methods.length === 0} className="rounded-2xl px-1" onClick={() => onChange({ ...pay, methods: [], given: "" })}>بعدين</Choice> : null}
        {METHODS.map(({ key, icon: Icon }) => (
          <Choice key={key} role={pay.split ? "checkbox" : "radio"} on={pay.methods.includes(key)} className="rounded-2xl px-1" onClick={() => pick(key)}><Icon className="size-4.5" /> {PAYMENT_LABEL[key]}</Choice>
        ))}
      </div>

      {pay.methods.includes("transfer") ? (
        banks.length ? (
          banks.length > 1 ? (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="الحساب اللي تحوّل عليه">
              {banks.map((b) => <Choice key={b.id} on={pay.bankId === b.id} onClick={() => onChange({ ...pay, bankId: b.id })}>{b.label}</Choice>)}
            </div>
          ) : null
        ) : <Notice tone="warn">ما فيه حسابات بنكية. صاحب العربة يضيفها من «الحسابات البنكية».</Notice>
      ) : null}

      {pay.split ? (
        pay.methods.length < 2 ? <p className="text-sm font-semibold text-ink-2">اختر طريقتين أو أكثر.</p> : (
          <div className="grid gap-2 rounded-2xl bg-muted p-3">
            {pay.methods.slice(0, -1).map((m) => (
              <label key={m} className="flex items-center gap-3 font-semibold">
                <span className="flex-1">{PAYMENT_LABEL[m]}</span>
                <Input dir="ltr" inputMode="decimal" value={pay.amounts[m] ?? ""} placeholder="0" aria-label={`مبلغ ${PAYMENT_LABEL[m]}`}
                  onChange={(e) => onChange({ ...pay, amounts: { ...pay.amounts, [m]: normalizeNumber(e.target.value) } })} className="num h-12 w-28 bg-card text-center font-display text-lg font-bold" />
              </label>
            ))}
            <p className="flex min-h-12 items-center gap-3 font-semibold"><span className="flex-1">{PAYMENT_LABEL[last]} <span className="text-sm font-normal text-ink-3">(الباقي)</span></span>
              <span className={cn("num w-28 text-center font-display text-lg font-bold", !parts && "text-ink-3")}>{parts ? sar(parts[parts.length - 1].amount) : "—"}</span></p>
          </div>
        )
      ) : null}

      {cashDue > 0 ? (
        <div className="grid gap-2 rounded-2xl bg-muted p-3">
          <div className="flex items-center gap-2">
            <span className="flex-1 text-sm font-semibold text-ink-2">كم أعطاك العميل؟</span>
            <Input dir="ltr" inputMode="decimal" value={pay.given} placeholder={sar(cashDue)} aria-label="كم أعطاك العميل" onChange={(e) => onChange({ ...pay, given: normalizeNumber(e.target.value) })} className="num h-12 w-28 bg-card text-center font-display text-lg font-bold" />
          </div>
          <div className="flex flex-wrap gap-2">
            {notesFor(cashDue).map((n) => <Choice key={n} on={given === n} className="min-w-16 flex-1" onClick={() => onChange({ ...pay, given: sar(n) })}><span className="num">{sar(n)}</span></Choice>)}
          </div>
          {given > 0 ? (
            <p role="status" className={cn("rounded-xl px-3 py-2 text-center font-display text-xl font-bold", given >= cashDue ? "bg-good-bg text-good" : "bg-warn-bg text-warn")}>
              {given >= cashDue ? <>رجّع له <span className="num">{sar(given - cashDue)}</span> ر.س</> : <>باقي عليه <span className="num">{sar(cashDue - given)}</span> ر.س</>}
            </p>
          ) : null}
        </div>
      ) : null}

      {total > 0 || extra ? (
        <div className="-mx-1 -my-1 flex flex-wrap items-center justify-between">
        {total > 0 ? <Button type="button" variant="ghost" className="px-3 text-sm text-sky-700" aria-pressed={pay.split}
          onClick={() => onChange({ ...pay, split: !pay.split, methods: pay.split ? pay.methods.slice(0, 1) : pay.methods, amounts: {}, given: "" })}>
          <Split /> {pay.split ? "طريقة وحدة" : "قسّم الدفع"}
        </Button> : null}
        {extra}
        </div>
      ) : null}
    </div>
  );
}
