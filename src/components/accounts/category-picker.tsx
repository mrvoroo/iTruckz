import { cn } from "@/lib/utils";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/validation";
import { EXPENSE_LABEL } from "@/components/orders/labels";
import { EXPENSE_ICON } from "./expense-icons";

/** بند المصروف: أيقونة وكلمة، لمسة وحدة */
export function CategoryPicker({ value, onChange }: { value: ExpenseCategory | null; onChange: (c: ExpenseCategory) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="نوع المصروف">
      {EXPENSE_CATEGORIES.map((c) => {
        const Icon = EXPENSE_ICON[c];
        const on = value === c;
        return (
          <button key={c} type="button" role="radio" aria-checked={on} onClick={() => onChange(c)}
            className={cn("grid min-h-18 content-center justify-items-center gap-1 rounded-2xl border-2 px-0.5 text-center text-xs font-semibold leading-tight transition-colors duration-150",
              on ? "border-sky-700 bg-sky-700 text-white" : "border-line bg-card text-ink-2 hover:border-sky-200")}>
            <Icon aria-hidden className={cn("size-5.5", !on && "text-sky-700")} /> {EXPENSE_LABEL[c]}
          </button>
        );
      })}
    </div>
  );
}
