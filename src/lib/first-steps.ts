export const FIRST_STEPS_COOKIE = "itz_first_steps";

const FIRST = "first=1"; // جاي من «ابدأ من هنا»: الصفحة توريه زر الخطوة الجاية بعد ما يخلص

export type FirstStep = { key: "menu" | "staff" | "order"; done: boolean; href: string; title: string; text: string };

/** «ابدأ من هنا»: كل خطوة تتعلّم من بيانات العربة نفسها، مو من دوسة */
export function firstSteps(base: string, d: { products: number; samplePrices: number; staff: number; hasOrder: boolean }): FirstStep[] {
  return [
    {
      key: "menu", href: `${base}/menu?${FIRST}`, title: "المنيو", done: d.products > 0 && d.samplePrices === 0,
      text: !d.products ? "نزّل منيو جاهز، أو أضف أصنافك" : d.samplePrices ? "أصنافك جاهزة، راجع الأسعار" : "أصنافك وأسعارك جاهزة",
    },
    { key: "staff", href: `${base}/staff?${FIRST}`, title: "الموظف", done: d.staff > 0, text: "أضف المندوب أو المطبخ برمز من 4 أرقام" },
    { key: "order", href: `${base}/order`, title: "أول طلب", done: d.hasOrder, text: "سجّل طلب وشوفه يوصل المطبخ" },
  ];
}
