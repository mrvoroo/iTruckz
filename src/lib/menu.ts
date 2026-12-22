import { toHalalas } from "./halalas.ts";

export type MenuOption = { id: string; name: string; price: number };
/** ask = false: أول اختيار بيتحدد لوحده من غير ما الشاشة تسأل (السكر) */
export type MenuGroup = { id: string; name: string; min: number; max: number; ask: boolean; options: MenuOption[] };
export type MenuProduct = { id: string; name: string; price: number; categoryId: string | null; soldOut: boolean; groups: MenuGroup[] };
export type MenuCategory = { id: string; name: string };
export type CartLine = { id: string; productId: string; qty: number; options: string[]; note: string };

/** اللي محدد من غير ما حد يدوس */
export const defaultOptions = (p: MenuProduct): string[] =>
  p.groups.filter((g) => g.min > 0 && !g.ask && g.options.length > 0).map((g) => g.options[0].id);

/** لازم نفتح ورقة الاختيارات؟ */
export const needsChoice = (p: MenuProduct): boolean => p.groups.some((g) => g.ask && g.options.length > 0);

const picked = (g: MenuGroup, ids: string[]) => g.options.filter((o) => ids.includes(o.id)).length;

/** أول مجموعة ناقصة */
export const missingGroup = (p: MenuProduct, ids: string[]): MenuGroup | null => p.groups.find((g) => picked(g, ids) < g.min) ?? null;

/** دوسة على اختيار: الواحد بس بيتبدّل، والأكتر بيتضاف لحد الأقصى */
export function toggleOption(g: MenuGroup, ids: string[], id: string): string[] {
  if (ids.includes(id)) return picked(g, ids) > g.min || g.max > 1 ? ids.filter((x) => x !== id) : ids;
  if (g.max === 1) return [...ids.filter((x) => !g.options.some((o) => o.id === x)), id];
  return picked(g, ids) >= g.max ? ids : [...ids, id];
}

/** سعر الواحد بالهللة، للعرض */
export const unitHalalas = (p: MenuProduct, ids: string[]): number =>
  p.groups.flatMap((g) => g.options).filter((o) => ids.includes(o.id)).reduce((s, o) => s + toHalalas(o.price), toHalalas(p.price));

/** أسماء الاختيارات من غير العادي */
export function optionNames(p: MenuProduct, ids: string[]): string[] {
  const quiet = defaultOptions(p);
  return p.groups.flatMap((g) => g.options).filter((o) => ids.includes(o.id) && !quiet.includes(o.id)).map((o) => o.name);
}

/** اللي لسه موجود في المنيو من اختيارات قديمة، ومكانه الافتراضي لو ناقص */
export function keepValid(p: MenuProduct, ids: string[]): string[] {
  const out = p.groups.flatMap((g) => g.options.filter((o) => ids.includes(o.id)).slice(0, g.max).map((o) => o.id));
  const add = p.groups.filter((g) => g.min > 0 && !g.ask && picked(g, out) === 0 && g.options.length > 0).map((g) => g.options[0].id);
  return [...out, ...add];
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** نفس المنتج بنفس الاختيارات يزيد سطره، وباختيارات مختلفة سطر جديد */
export function addLine(lines: CartLine[], line: CartLine): CartLine[] {
  const i = lines.findIndex((l) => l.productId === line.productId && l.note === line.note && same(l.options, line.options));
  return i < 0 ? [...lines, line] : lines.map((l, k) => (k === i ? { ...l, qty: Math.min(99, l.qty + line.qty) } : l));
}
