// كل كود خطأ من الداتابيز ← وش صار، ووش تسوي، وزر يوصّلك للحل. جدول واحد لكل الشاشات.
// كود جديد في migration من غير سطر هنا = errors.test.ts يفشل.

/** وين يروح الزر. من غير زر = الحل في نفس الشاشة قدامه (خانة ناقصة أو رقم غلط) */
export type Fix = "reload" | "login" | "shift" | "orders" | "menu" | "expenses" | "settings" | "trucks" | "bank" | "stock" | "support";
type Row = readonly [what: string, action: string, fix?: Fix];

export const FIX: Record<Fix, { label: string; href?: string }> = {
  reload: { label: "حدّث الصفحة" },
  login: { label: "سجّل دخولك" },
  shift: { label: "افتح الوردية", href: "/shift" },
  orders: { label: "افتح الطلبات", href: "/orders" },
  menu: { label: "افتح المنيو", href: "/menu" },
  expenses: { label: "افتح المصاريف", href: "/expenses" },
  settings: { label: "افتح بيانات الفاتورة", href: "/settings" },
  trucks: { label: "افتح العربات", href: "/trucks" },
  bank: { label: "افتح الحسابات البنكية", href: "/bank" },
  stock: { label: "افتح البضاعة", href: "/stock" },
  support: { label: "كلّمنا", href: "/support" },
};

const LOCKED: Row = ["هذا السجل محفوظ وما يتغيّر.", "سجّل حركة جديدة بدل ما تعدّل القديمة.", "reload"];
const EINVOICE: Row = ["فيه مشكلة في الفاتورة الإلكترونية.", "كلّمنا ونحلّها معك.", "support"];
const SCREEN: Row = ["فيه رقم أو اختيار غير صحيح.", "حدّث الصفحة وجرّب مرة ثانية.", "reload"];

export const ERRORS: Record<string, Row> = {
  // الدخول والصلاحيات
  not_authenticated: ["انتهى دخولك.", "سجّل دخولك مرة ثانية.", "login"],
  forbidden: ["ما عندك صلاحية لهذي الخطوة.", "كلّم صاحب العربة أو المدير."],
  forbidden_truck: ["أنت غير مسجّل على هذي العربة.", "كلّم صاحب العربة ينقلك عليها."],
  kitchen_forbidden: ["المطبخ ما يقدر يسوي هذي الخطوة.", "قول للمندوب يسويها من جهازه."],
  subscription_inactive: ["اشتراك العربة متوقف، فالبيع واقف.", "صاحب العربة يجدّد الاشتراك ويرجع البيع.", "support"],
  already_member: ["حسابك مسجّل على عربة من قبل.", "ادخل على عربتك.", "login"],
  slug_unavailable: ["هذا الرابط مأخوذ.", "اختر رابط ثاني."],
  last_owner: ["لازم يبقى مالك واحد للعربة.", "أضف مالك ثاني قبل."],
  not_found: ["ما لقينا اللي تدوّر عليه.", "يمكن انمسح. حدّث الصفحة.", "reload"],

  // المنيو والاختيارات
  sold_out: ["فيه صنف خلص اليوم.", "شيله من السلة وكمّل."],
  unknown_product: ["فيه منتج انشال من المنيو.", "حدّث الصفحة وأضف غيره.", "reload"],
  option_required: ["فيه صنف ناقصه اختيار.", "افتح السلة وكمّله."],
  option_limit: ["فيه صنف اختياراته أكثر من المسموح.", "افتح السلة وشيل الزايد."],
  option_twice: ["فيه اختيار مكرر في نفس الصنف.", "افتح السلة وشيل المكرر."],
  option_unavailable: ["فيه إضافة وقفت من المنيو.", "حدّث الصفحة واختر غيرها.", "reload"],
  unknown_option: ["فيه إضافة انشالت من المنيو.", "حدّث الصفحة واختر غيرها.", "reload"],
  unknown_group: ["المجموعة هذي انشالت.", "حدّث الصفحة وشوف الموجود.", "reload"],
  invalid_group: ["المجموعة ناقصها شي.", "تأكد من الاسم، وإن فيها اختيار واحد على الأقل بسعره."],
  menu_not_empty: ["عندك منيو من قبل.", "عدّل عليه أو أضف منتجات له.", "reload"],
  unknown_menu: ["ما فيه منيو جاهز لهذا النوع.", "اختر نوع ثاني، أو أضف أصنافك بنفسك."],

  // الطلب
  empty_order: ["ما بقى في الطلب شي.", "أضف صنف، ولو العميل ما يبيه ألغِ الطلب."],
  invalid_qty: ["الكمية غير صحيحة.", "حط رقم من 1 إلى 99."],
  invalid_item: ["الطلب تغيّر من جهاز ثاني.", "حدّث الصفحة وعدّل من جديد.", "reload"],
  invalid_phone: ["رقم الجوال غير صحيح.", "اكتبه كذا: 05 وبعدها 8 أرقام."],
  invalid_transition: ["الطلب تحرّك من جهاز ثاني.", "حدّث الصفحة وشوف وين وصل.", "reload"],
  order_closed: ["الطلب تقفّل خلاص.", "سوّ طلب جديد لو العميل يبي شي ثاني.", "reload"],
  deliver_requires_payment: ["الطلب ما اندفع للحين.", "اضغط «ادفع» أول، وبعدها سلّمه."],
  not_delivered: ["الطلب ما تسلّم للحين.", "استخدم «إلغاء الطلب» بدل المرتجع."],
  cancel_requires_reason: ["ناقص سبب الإلغاء.", "اكتبه بكلمتين."],
  runner_cannot_cancel_paid: ["الطلب مدفوع، والمدير بس يلغيه.", "كلّم المدير يلغيه من جهازه."],
  refund_requires_cancel: ["ما ترجع الفلوس والطلب شغّال.", "ألغِ الطلب أول."],

  // الدفع والخصم
  paid_needs_method: ["ما اخترت طريقة الدفع.", "اختر كاش أو شبكة أو تحويل."],
  invalid_method: ["طريقة الدفع هذي ما تنفع هنا.", "اختر طريقة ثانية."],
  already_paid: ["الطلب مدفوع من قبل.", "لا تقبض مرة ثانية. حدّث الصفحة.", "reload"],
  not_paid: ["الطلب ما هو مدفوع.", "حدّث الصفحة وشوف حالته.", "reload"],
  payment_mismatch: ["إجمالي الطلب تغيّر.", "حدّث الصفحة، وشوف المبلغ الجديد قبل ما تقبض.", "reload"],
  unknown_bank: ["الحساب البنكي هذا انشال.", "حدّث الصفحة واختر حساب ثاني.", "reload"],
  refund_choice_required: ["ما قلت لنا: رجّعت الفلوس أو لا؟", "اختر واحد منها وكمّل."],
  only_manager_refund: ["المدير بس يرجّع الفلوس.", "كلّم المدير يرجّعها من جهازه."],
  only_manager_unpay: ["المدير بس يغيّر دفع طلب مدفوع.", "كلّم المدير يغيّره من جهازه."],
  discount_after_payment: ["الطلب مدفوع، فما ينفع خصم.", "المدير يقدر يرجّع الفلوس."],
  discount_needs_manager: ["الخصم أكبر من حدّك.", "خل المدير يكتب رمزه ويوافق."],
  discount_exists: ["الطلب عليه خصم من قبل.", "حدّث الصفحة وتشوفه.", "reload"],
  discount_reason: ["ناقص سبب الخصم.", "اكتبه بكلمتين."],
  invalid_discount: ["الخصم غير صحيح.", "حط رقم أقل من قيمة الطلب."],

  // الوردية والدرج
  shift_required: ["ما فيه وردية مفتوحة، والكاش يحتاجها.", "ابدأ الوردية وكمّل.", "shift"],
  shift_closed: ["الوردية تقفّلت خلاص.", "افتح وردية جديدة وكمّل عليها.", "shift"],
  shift_already_open: ["الوردية مفتوحة من جهاز ثاني.", "كمّل عليها، ما تحتاج وحدة جديدة.", "shift"],
  more_than_counted: ["المبلغ أكثر من الكاش اللي انعدّ.", "تأكد من الرقم واكتبه من جديد."],
  category_required: ["ما اخترت نوع المصروف.", "اختر واحد من الأنواع."],
  note_required: ["ناقص المصروف راح في إيش.", "اكتبه بكلمتين."],
  reason_required: ["ناقص السبب.", "اكتبه بكلمتين."],
  customer_has_open_order: ["العميل له طلب ما خلص.", "سلّم الطلب أو ألغه، وبعدها امسح بياناته.", "orders"],
  invalid_receiver: ["المستلم لازم يكون مدير شغّال.", "اختر مدير ثاني."],
  pin_required: ["ناقص رمز المستلم.", "خل المستلم يكتب رمزه."],
  already_voided: ["الحركة هذي تراجعوا عنها من قبل.", "حدّث الصفحة.", "reload"],
  expense_locked: ["المصروف هذا طلع من درج الوردية.", "تراجع عنه من شاشة الوردية.", "shift"],
  invalid_amount: ["المبلغ غير صحيح.", "اكتب رقم أكبر من صفر."],
  invalid_kind: SCREEN,
  invalid_metric: SCREEN,
  invalid_range: ["التاريخ غير صحيح.", "خل البداية قبل النهاية، والفترة أقصر."],
  invalid_rule: ["فيه رقم غير صحيح في القواعد.", "راجع الأرقام واحفظ مرة ثانية."],

  // البضاعة
  stock_item_unknown: ["الصنف هذا انشال من البضاعة.", "حدّث الصفحة وشوف الموجود.", "reload"],
  stock_limit: ["عندك 10 أصناف تنعدّ، وهذا الحد.", "أوقف صنف ما تحتاجه وأضف هذا."],
  stock_item_invalid: ["بيانات الصنف ناقصة أو غير صحيحة.", "راجع الاسم وعدد الباكيت."],
  stock_usage_invalid: ["ما حددت وش ينباع من هذا الصنف.", "اختر منتج واحد على الأقل وكم ياخذ."],
  stock_qty_invalid: ["العدد غير صحيح.", "اكتب رقم صحيح من غير كسور."],
  stock_count_incomplete: ["فيه صنف ما انعدّ، أو الأصناف تغيّرت.", "حدّث الصفحة وعدّها كلها.", "reload"],
  stock_expense_locked: ["المصروف هذا شراء بضاعة.", "امسحه وسجّل الشراء من جديد.", "stock"],

  // العربات والاشتراك
  truck_limit: ["وصلت حد العربات في باقتك.", "كلّمنا ونكبّر الباقة.", "support"],
  last_truck: ["لازم تبقى عربة وحدة شغّالة.", "شغّل عربة ثانية قبل ما توقف هذي."],
  invalid_days: ["عدد الأيام غير صحيح.", "اكتب رقم ثاني."],
  invalid_months: ["المدة غير صحيحة.", "اختر واحدة من المدد."],
  invalid_extra: ["عدد العربات الزيادة غير صحيح.", "اكتب رقم من 0 إلى 50."],
  not_trial: ["العميل ما هو في التجربة.", "حدّث الصفحة وشوف حالته.", "reload"],

  // الفاتورة
  invoice_requires_payment: ["الفاتورة تطلع بعد الدفع.", "سجّل الدفع أول."],
  vat_number_missing: ["الرقم الضريبي ناقص.", "أضفه من بيانات الفاتورة وجرّب مرة ثانية.", "settings"],
  vat_number_linked: ["الرقم الضريبي مربوط بهيئة الزكاة.", "كلّمنا لو تبي تغيّره.", "support"],
  tenants_vat_format: ["الرقم الضريبي غير صحيح.", "لازم 15 رقم، يبدأ وينتهي بـ 3."],
  einvoice_already_linked: ["العربة مربوطة بالهيئة من قبل.", "ما تحتاج تسوي شي. حدّث الصفحة.", "reload"],
  einvoice_vat_changed: ["الرقم الضريبي تغيّر أثناء الربط.", "طلّع رمز جديد من «فاتورة» وجرّب."],
  einvoice_unfinished: ["فيه فواتير ما وصلت الهيئة.", "كلّمنا نوصّلها قبل ما تغيّر الربط.", "support"],
  einvoice_not_linked: ["العربة ما هي مربوطة بالهيئة.", "اربطها من بيانات الفاتورة.", "settings"],
  einvoice_missing_data: ["بيانات المنشأة ناقصة.", "كمّلها من بيانات الفاتورة.", "settings"],
  einvoice_name_too_long: ["اسم العربة طويل على الفاتورة.", "قصّره من بيانات الفاتورة.", "settings"],
  tlv_too_long: ["اسم العربة طويل على رمز الفاتورة.", "قصّره من بيانات الفاتورة.", "settings"],
  einvoice_bad_hash: EINVOICE, einvoice_bad_outcome: EINVOICE, einvoice_bad_state: EINVOICE, einvoice_immutable: EINVOICE, einvoice_items_mismatch: EINVOICE,
  einvoice_keys_missing: EINVOICE, einvoice_not_rejected: EINVOICE, einvoice_not_sealed: EINVOICE, einvoice_partial_credit: EINVOICE,
  einvoice_unit_changed: EINVOICE, einvoice_vat_mismatch: EINVOICE,

  // سجلات ما تتعدّل
  cash_movements_immutable: LOCKED, payments_immutable: LOCKED, immutable_field: LOCKED,
  too_large: ["البيانات أكبر من المسموح.", "قصّر النص وجرّب مرة ثانية."],
};

const FALLBACK: Row = ["صار خلل عندنا.", "حدّث الصفحة وجرّب مرة ثانية.", "reload"];
const EXPIRED = /jwt|refresh token|session_not_found/i;
const say = (r: Row) => `${r[0]} ${r[1]}`;

/** الكود اللي جوه رسالة الداتابيز، وnull لو خطأ ما نعرفه (غالباً مؤقت) */
export function errorCode(message: string): string | null {
  const words = message.match(/[a-z]+(?:_[a-z]+)*/g) ?? [];
  const code = words.find((w) => Object.hasOwn(ERRORS, w));
  if (code) return code;
  if (EXPIRED.test(message)) return "not_authenticated";
  return words.some((w) => w.endsWith("_immutable")) ? "immutable_field" : null;
}

/** الكلام اللي يظهر للمستخدم. عمره ما يرجّع كود ولا إنجليزي. fallback = جملة أوضح لو الشاشة تعرف وش فشل */
export function errorText(message: string, fallback = say(FALLBACK)): string {
  const code = errorCode(message);
  return code ? say(ERRORS[code]) : fallback;
}

/** النت طاح والشاشة تنادي السيرفر */
export const OFFLINE_TEXT = "ما وصلنا للسيرفر. تأكد من النت وجرّب مرة ثانية.";
export const LOGIN_TEXT = say(ERRORS.not_authenticated);

const FIX_BY_TEXT = new Map([FALLBACK, ...Object.values(ERRORS)].map((r) => [say(r), r[2]]));
/** زر الحل لجملة طالعة من الجدول */
export const fixFor = (text: string): Fix | undefined => FIX_BY_TEXT.get(text);
