// جملة لكل تنبيه، بأرقام السيرفر زي ما هي. الاختبار بيتأكد إن كل نوع في الداتابيز له جملة هنا.
export const ALERT_KINDS = [
  "shortage", "overage", "repeat_shortage", "opening_gap", "device_gap", "rejected_order", "no_shift", "cancel_after_prep", "many_cancels",
  "method_change", "price_mismatch", "refund", "ready_unpaid", "shift_open_long", "late_cash", "outside_shift", "late_upload", "old_price",
  "new_device", "off_hours", "rules_changed", "unpaid_at_close", "big_expense", "admin_handover", "movement_void",
  "free_order", "many_discounts", "item_removed", "old_menu",
  "stock_short", "stock_low", "stock_waste", "stock_uncounted", "stock_changed",
  "card_short", "card_over", "card_uncounted",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export function alertText(kind: string, d: Record<string, unknown>, names: Map<string, string>): string {
  const sum = (v: unknown) => { const x = Math.abs(Number(v ?? 0)); return Number.isInteger(x) ? String(x) : x.toFixed(2); };
  const order = d.number ? `طلب #${d.number}` : "طلب";
  const who = (id: unknown) => names.get(String(id)) ?? "الموظف";
  const reason = d.reason ? ` · «${d.reason}»` : "";
  const item = d.name ? `«${d.name}»` : "البضاعة";
  switch (kind) {
    case "shortage": return `عجز ${sum(d.difference)} ر.س في الدرج. المفروض ${sum(d.expected_cash)} وانعدّ ${sum(d.counted_cash)}${d.note ? ` · «${d.note}»` : ""}`;
    case "overage": return `زيادة ${sum(d.difference)} ر.س في الدرج. ممكن فيه بيع ما تسجّل`;
    case "repeat_shortage": return `عجز متكرر: ${sum(d.count)} مرات في آخر ${sum(d.window)} ورديات`;
    case "opening_gap": return `الدرج بدأ ${Number(d.gap ?? 0) < 0 ? "ناقص" : "زايد"} ${sum(d.gap)} ر.س. ${who(d.closed_by)} ترك ${sum(d.left_cash)} وانعدّ ${sum(d.opening_cash)}`;
    case "device_gap": return Number(d.count ?? 1) === 1 ? "طلب انكتب على الجهاز وما وصل. اسأل الموظف عنه" : `${sum(d.count)} طلبات انكتبت على الجهاز وما وصلت. اسأل الموظف عنها`;
    case "rejected_order": return `طلب من الجهاز ما انقبل بـ ${sum(d.total)} ر.س${reason}. راجعه تحت`;
    case "no_shift": return `${order} كاش ${sum(d.cash ?? d.total)} ر.س من غير وردية مفتوحة`;
    case "cancel_after_prep": return `${order} تلغى بعد ما بدأ تجهيزه${d.refunded ? "، والفلوس رجعت" : ""} · ${sum(d.total)} ر.س${reason}`;
    case "many_cancels": return `إلغاء كثير اليوم: ${sum(d.cancels)} إلغاء من ${sum(d.orders)} طلب`;
    case "method_change": return `${order} تغيّرت طريقة دفعه بعد ما اندفع · ${sum(d.total)} ر.س${reason}`;
    case "price_mismatch": return `${order}: الشاشة قالت ${sum(d.client_total)} ر.س والمسجّل ${sum(d.total)} ر.س`;
    case "refund": return `${order} رجعت فلوسه · ${sum(d.total)} ر.س${reason}`;
    case "ready_unpaid": return `${order} جاهز وتأخر دفعه · ${sum(d.total)} ر.س`;
    case "shift_open_long": return "الوردية مفتوحة من وقت طويل وما تقفّلت";
    case "late_cash": return `${order} كاش ${sum(d.cash ?? d.total)} ر.س وصل بعد ما تقفّلت ورديته`;
    case "outside_shift": return `${order} كاش ${sum(d.cash ?? d.total)} ر.س وقته برّا أي وردية`;
    case "late_upload": return d.after_expiry ? `${order} انباع بدون نت قبل ما يخلص الاشتراك ووصل بعده` : `${order} وصل من الجهاز بعد أكثر من يوم`;
    case "old_price": return `${order} انباع بسعر قديم`;
    case "new_device": return `جهاز جديد بدأ يبيع${d.number ? ` من طلب #${d.number}` : ""}. لو ما تعرفه اسأل الموظف`;
    case "off_hours": return "بيع بعد ما تقفّلت الوردية ومن غير وردية جديدة";
    case "rules_changed": return "تغيّرت قواعد التنبيهات";
    case "unpaid_at_close": return `الوردية تقفّلت وفيها ${sum(d.count)} طلب ما اندفع بـ ${sum(d.total)} ر.س`;
    case "big_expense": return `مصاريف المندوب من الدرج وصلت ${sum(d.total)} ر.س في الوردية. آخرها ${sum(d.amount)}${d.note ? ` · «${d.note}»` : ""}`;
    case "admin_handover": return `سجّل إنه استلم كاش ${sum(d.amount)} ر.س من الدرج بنفسه`;
    case "movement_void": return `تراجع عن ${d.kind === "handover" ? "تسليم كاش" : d.kind === "expense" ? "مصروف" : "إضافة كاش"} ${sum(d.amount)} ر.س${reason}`;
    case "free_order": return `${order} انعطى مجاني · ${sum(d.amount)} ر.س${reason}${d.approved_by ? ` · وافق ${who(d.approved_by)}` : ""}`;
    case "many_discounts": return `خصومات كثيرة اليوم: ${sum(d.amount)} ر.س من مبيعات ${sum(d.sales)}`;
    case "item_removed": {
      const gone = Array.isArray(d.removed) ? (d.removed as Record<string, unknown>[]).map((x) => `${sum(x.qty)}× ${String(x.name ?? "")}`).join("، ") : "";
      return `${order} انشال منه${gone ? ` ${gone}` : " صنف"} بعد ما بدأ تجهيزه${reason}`;
    }
    case "old_menu": return `${order} انباع بمنيو قديم، وفيه صنف اختياراته تغيّرت`;
    case "stock_short": return `ناقص ${sum(d.short)} من ${item}${d.week ? " في آخر أسبوع" : ""}${Number(d.value ?? 0) ? `، حوالي ${sum(d.value)} ر.س` : ""}. انباع منه ${sum(d.used)} في نفس المدة`;
    case "stock_low": return Number(d.left ?? 0) > 0 ? `باقي ${sum(d.left)} بس من ${item}` : `${item} المفروض خلص. اشترِ، أو عدّها لو باقي عندك`;
    case "stock_waste": return `سجّل تلف ${sum(d.qty)} من ${item} في أسبوع، وانباع منه ${sum(d.used)}${reason}`;
    case "stock_uncounted": return "الوردية تقفّلت والبضاعة ما انعدّت";
    case "stock_changed": return d.what === "purchase_undo" ? `انمسح شراء ${sum(d.qty)} من ${item} بـ ${sum(d.amount)} ر.س`
      : d.what === "pause" ? `وقّف عدّ ${item}` : d.what === "resume" ? `رجّع عدّ ${item} من جديد` : `غيّر المنتجات اللي تنقص من ${item}`;
    case "card_short": return `الشبكة ناقصة ${sum(d.difference)} ر.س. المسجّل ${sum(d.expected_card)} وجهاز الشبكة ${sum(d.counted_card)}. ممكن بيع كاش تسجّل شبكة${d.note ? ` · «${d.note}»` : ""}`;
    case "card_over": return `جهاز الشبكة زايد ${sum(d.difference)} ر.س عن المسجّل. ممكن بيع شبكة تسجّل كاش، أو ما تسجّل${d.note ? ` · «${d.note}»` : ""}`;
    case "card_uncounted": return `قفّل الوردية وما كتب إجمالي جهاز الشبكة. المسجّل ${sum(d.expected_card)} ر.س`;
    default: return "تنبيه يحتاج مراجعة";
  }
}
