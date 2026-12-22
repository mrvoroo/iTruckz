/** اللي يشوفه أي موظف: الاسم وحجم الباكيت بس. الرصيد والسعر ما يوصلون جهازه أصلاً */
export type CountItem = { id: string; name: string; packSize: number };
export type Usage = { productId: string | null; optionId: string | null; qty: number; instead: string | null };
export type StockItem = CountItem & { active: boolean; lowAt: number; packPrice: number | null; balance: number; countedAt: string | null; usage: Usage[] };
export type StockGap = { key: string; at: string; name: string; diff: number; value: number; who: string | null };
export type StockMove = { id: string; kind: "purchase" | "waste"; at: string; name: string; qty: number; amount: number | null; note: string | null; who: string; fromOrder: boolean; undo: boolean };
export type MenuLinks = { products: { id: string; name: string }[]; groups: { id: string; name: string; options: { id: string; name: string }[] }[] };
