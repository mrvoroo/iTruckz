import { CircleEllipsis, Flame, Fuel, MapPin, Package, Users, Wrench, Zap, type LucideIcon } from "lucide-react";
import type { ExpenseCategory } from "@/lib/validation";

export const EXPENSE_ICON: Record<ExpenseCategory, LucideIcon> = {
  fuel: Fuel, gas: Flame, generator: Zap, location: MapPin, salaries: Users, supplies: Package, maintenance: Wrench, other: CircleEllipsis,
};
export const expenseIcon = (c: string | null): LucideIcon => EXPENSE_ICON[c as ExpenseCategory] ?? CircleEllipsis;
