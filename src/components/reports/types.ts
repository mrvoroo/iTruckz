// شكل اللي راجع من دوال التقارير (supabase/migrations/20270221000001_reports.sql). للعرض بس.
type Money = number;
export type Totals = {
  revenue: Money; refunds: Money; vat: Money; cost: Money; waste: Money; discounts: Money; sold: number; orders: number; cancelled: number; unpaid: Money;
  expenses: Money; general_expenses: Money; stock_bought: Money; gross: Money; net: Money; margin_pct: number | null; avg_order: Money | null;
};
export type Profit = Totals & {
  partial: boolean;
  stock_no_cost: string[];
  previous: Totals & { from: string; to: string };
  change: { net: Money; revenue: Money; revenue_pct: number | null };
  by_method: Partial<Record<"cash" | "card" | "transfer", Money>>;
  transfers: { id: string | null; label: string; total: Money; count: number }[];
  top_products: { name: string; qty: number; revenue: Money; profit: Money }[];
  hours: { hour: number; orders: number }[];
  expenses_by: Record<string, Money>;
  days: { day: string; revenue: Money; net: Money; orders: number }[];
};
export type Cash = {
  opening: Money; closing: Money; sales: Money; refunds: Money; corrections: Money; outside: Money; carried: Money; first_float: Money; opening_gaps: Money; added: Money;
  expenses: Money; handovers: Money; differences: Money; unexplained: Money; card: Money; transfer: Money;
  banks: { id: string | null; label: string; account: string | null; total: Money; count: number }[];
  received: { name: string; total: Money; count: number }[];
  drawers: { truck: string; cash: Money; open: boolean; staff: string | null }[];
  shifts: { id: string; truck: string; staff: string; closed_by: string; opened_at: string; closed_at: string; expected: Money; counted: Money; difference: Money; card: Money; card_counted: Money | null; card_difference: Money | null }[];
};
export type StaffRow = {
  uid: string | null; name: string; role: string | null; active: boolean; sales: Money; orders: number; avg_order: Money | null; refunds: Money; refund_count: number; discounts: Money;
  cancelled: number; cancelled_total: Money; corrections: number; removed: number; shifts: number; shortage: Money; overage: Money; short_shifts: number; flags: ("shortage" | "cancels" | "discounts")[];
};
type StockLine = { name: string; short: number; value: Money; waste: number };
/** null = البضاعة ما اشتغلت */
export type Stock = {
  items: (StockLine & { id: string; bought: number; bought_amount: Money; sold: number; waste_orders: number; extra: number })[];
  staff: (StockLine & { uid: string | null; waste_flag: boolean; items: StockLine[] })[];
} | null;
export type MenuClass = "star" | "thin" | "hidden" | "dog" | "no_cost" | "new" | "early";
export type MenuRow = { id: string | null; name: string; price: Money | null; qty: number; revenue: Money; cost: Money; profit: Money; unit_profit: Money | null; margin_pct: number | null; class: MenuClass };
export type Menu = { sold: number; revenue: Money; profit: Money; products: MenuRow[]; other: { revenue: Money; profit: Money }; options: { name: string; qty: number; revenue: Money; profit: Money }[] };
export type Heat = {
  cells: { dow: number; hour: number; revenue: Money; orders: number }[];
  dows: { dow: number; days: number; revenue: Money; orders: number; avg: Money }[];
  break_even: { status: "ok" | "early" | "no_fixed" | "loss"; work_days: number; fixed?: Money; fixed_per_day?: Money; margin_pct?: number; sales_needed?: Money | null; avg_sales?: Money };
};
export type Trucks = {
  general_expenses: Money;
  trucks: { id: string; name: string; revenue: Money; vat: Money; cost: Money; waste: Money; expenses: Money; shared: Money; net: Money; orders: number; days: number; avg_order: Money | null; per_day: Money | null }[];
};
export type Customers = {
  segments: { key: "new" | "returning" | "unknown"; customers: number; orders: number; revenue: Money }[];
  top: { id: string; plate: string | null; car: string; phone_hint: string | null; orders: number; revenue: Money }[];
  lost_count: number; lost_spent: Money;
  lost: { id: string; plate: string | null; car: string; phone: string | null; orders: number; spent: Money; last_at: string; days: number }[];
};
export type Kitchen = { timed: number; untimed: number; avg: number | null; median: number | null; slow_10pct: number | null; late: number; hours: { hour: number; avg: number; orders: number }[] };
type VatLine = { taxable: Money; sales_vat: Money; refunds: Money; refunds_vat: Money; untaxed: Money; vat: Money };
export type Vat = VatLine & { net_taxable: Money; registered: boolean; no_invoice: number; months: (VatLine & { month: string })[] };
export type OrderRow = {
  id: string; number: number; day: string; at: string; amount: Money; total: Money; minutes: number | null; status: string; payment_status: string; truck: string; staff: string;
  plate: string | null; car: string; methods: string[] | null; reason: string | null; discount: Money; items: string | null;
};
export type Behind = { count: number; total: Money; rows: OrderRow[] };
export type Brief = {
  today: string; cash: Money; open_shifts: number; has_shifts: boolean; alerts: number; alerts_bad: number;
  insight: { dow: number | null; hour: number; pct: number } | null;
  tomorrow: { dow: number; avg: Money; weeks: number; hour: number | null; product: string | null; qty: number | null } | null;
};
export type Daily = Totals & { day: string; closed_at: string; previous_net: Money; change: Money; difference: Money; handed: Money; drawer: Money; top: { name: string; qty: number } | null };
