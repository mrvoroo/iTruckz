# المرحلة 1 — قلب الفلوس

**الهدف:** دفتر `payments` ما بيتعدّلش، ومفيش مستخدم يكتب على `orders` أو `customers` مباشرة.
**يقفل:** F-1، F-2، F-3، F-4، F-5، T-1، T-2، T-3، T-4، T-8. **الفرع:** `money-core`.
**مش هنا:** شاشات الخصم والدفع المقسوم (4)، وإجبار الوردية (2).

## الثغرات متجربة
`supabase/probes/staff_tampering.sql` بيثبتها بحساب مندوب. انسخه لـ `supabase/tests/99_probe.sql` مؤقتاً، شغّل `npm run test:db`، واقرا سطور `PROBE`، وامسح النسخة.

## الملفات
- `supabase/migrations/20270124000001_payments_ledger.sql` — الجداول والدوال ونقل البيانات القديمة.
- `supabase/tests/11_invariants.sql` — دالة `tests.check_invariants` (بعد `10_` اللي بيعمل schema `tests`؛ السكربت بيشغّل `[1-9]*` بس).
- `supabase/tests/90_payments_ledger.sql` — اختبارات المرحلة.
- `src/app/t/[slug]/order-actions.ts` — ينادي الدوال بدل `update`.
- `src/lib/offline/db.ts` و`sync.ts` و`src/lib/validation.ts` — `menuAt` و`clientTotal`.
- `scripts/check-migrations.sh` + خطوة في `ci.yml` (F-5).

## الجداول
- `app.payment_kind`: `sale | refund | correction`.
- `public.payments`: `id uuid pk`، `tenant_id`، `truck_id`، `order_id`، `shift_id null`، `kind`، `method` (ممنوع `later`)، `amount numeric(12,2) <> 0` (السالب خارج)، `bank_account_id`، `at` (وقت الحركة الحقيقي)، `recorded_at default now()`، `by`، `reason`.
  القراية بـ `can_see_truck`، والكتابة من الدوال بس، و trigger يرفض أي `update`/`delete` حتى من `service_role` (إلا مسح العميل كله).
- `public.product_prices`: `tenant_id`، `product_id`، `price`، `cost`، `valid_from`. بيتملى بـ trigger على `products`.
- `public.credit_notes`: `tenant_id`، `number` متسلسل لكل عميل، `invoice_id unique`، `total`، `vat`، `issued_at`، `qr_tlv`.
- `orders`: `vat_rate`، `vat_amount`، `client_total`. `tenants`: `day_cutoff time default '04:00'`.

## الدوال (كلها `security definer` وبتتحقق من الدور)
- `app.business_day(t uuid, ts timestamptz) returns date` — بتوقيت الرياض ناقص `day_cutoff`. كل حساب يوم في SQL يعدّي منها.
- `public.pay_order(p_order uuid, p_parts jsonb) returns public.orders` — `p_parts = [{id, method, amount, bank_account_id}]`. المجموع لازم = `total` وإلا `payment_mismatch`. نفس `id` مرتين = نفس النتيجة.
- `public.change_payment_method(p_order uuid, p_method app.payment_method, p_bank uuid, p_reason text) returns public.orders` — مدير بس، والسبب إجباري. سطر `correction` سالب بالقديم + موجب بالجديد، بوقت دلوقتي.
- `public.cancel_order(p_order uuid, p_reason text, p_refund boolean) returns public.orders` — المدفوع للمدير بس. `p_refund` بيعمل سطر `refund` سالب، ولو فيه فاتورة `credit_notes` في نفس العملية.
- `public.advance_order(p_order uuid, p_to app.order_status) returns public.orders` — نفس قواعد `guard_order_update` الحالية.
- `public.update_customer(p_customer uuid, p_car_type text, p_car_color text, p_phone text) returns void`.
- `public.place_order(p_tenant, p_order)` — نفس التوقيع. جديد: `parts` بدل `paid` (مع قبول القديم)، `menu_at`، `client_total`.
- «رجّع لـ ما اتدفعش» يتشال. البديل: `change_payment_method` أو إلغاء برجوع الفلوس.

## قرارات محسومة
- **`revoke update on orders, customers from authenticated`.** قفل الخانات واحدة واحدة هو اللي سابها مفتوحة. `payment_status` و`payment_method` يفضلوا على الطلب كنسخة للعرض، الدوال بس تكتبهم. المقسوم: `payment_method` = الجزء الأكبر.
- **وقت الدفع بدون نت:** `at` = وقت الجهاز لو جوه 24 ساعة، وإلا وقت الرفع + سطر `late_upload` في `audit_log`.
- **سعر بدون نت:** السعر اللي كان ساري وقت `menu_at` (آخر مرة الجهاز نزّل المنيو، جوه 24 ساعة). لو مختلف عن السعر الحالي: سطر `old_price`. لو `client_total <> total`: سطر `price_mismatch`. سعر الجهاز نفسه ما بيتصدّقش.
- **الوردية المقفولة:** `summary` ما يتغيرش. كاش وقته جوه وردية مقفولة واترفع بعدها يظهر `late_cash`، والفرق المصحح = `difference − late_cash`.
- **الإيراد** = مجموع `payments.amount` حسب يوم `at`. **الضريبة** = مجموع `orders.vat_amount` للبيع ناقص المرتجع. **الهدر** = تكلفة الملغي بعد `preparing_at`.
- **الكمية:** من 1 لـ 99، غير كده `invalid_qty`.
- **البيانات القديمة:** كل طلب `paid`/`refunded` ياخد سطر `sale` بـ `paid_at`، والمرتجع سطر `refund` بـ `cancelled_at`. `vat_amount` القديم من فاتورته لو موجودة، وإلا صفر.

## المهام (كل واحدة: اختبار بيفشل ← كود ← ناجح ← commit)
- [x] **1. الثوابت:** `tests.check_invariants(p_tenant uuid default null) returns table(rule text, detail text)` بـ I-1، I-2، I-3، I-5، I-6، I-8، I-9، I-11. تتنادى في آخر كل ملف اختبار: `select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة')`. الموجود فيه اختبارات بتعدّل بيانات بالإيد: صلّح بياناتها، ما تضعّفش الثابت.
- [x] **2. الدفتر:** جدول + نقل قديم + رفض التعديل. اختبار: `update`/`delete` على `payments` بيفشل للمالك ولـ `service_role`.
- [x] **3. الدوال وقفل الجداول:** اختبار: كل `update` في ملف الـ probe بيرجع `permission denied`، والمندوب ممنوع من `change_payment_method`، والمدير لازم سبب.
- [x] **4. بدون نت:** بيع كاش 09:00، تقفيل 10:00، رفع 12:00 ← `late_cash` = المبلغ، والوردية الجديدة صفر. وسعر 10 بقى 15 والجهاز معاه منيو قديم ← الإجمالي 10 وسطر `old_price`.
- [x] **5. الضريبة والتقرير:** تسجيل ضريبي نص الشهر ← البيع اللي قبله ضريبته صفر، ومجموع التقرير = الفواتير − الإشعارات الدائنة (I-7). ومجموع كاش التقرير = مجموع كاش الورديات (I-4).
- [x] **6. الإشعار الدائن:** رجوع فلوس لطلب بفاتورة ← إشعار واحد برقم متسلسل، ورابط الإيصال يوضح إنها مرتجعة.
- [x] **7. يوم العربة:** بيع الجمعة 02:30 ← `business_day` الخميس. بيع 04:01 ← الجمعة.
- [x] **8. الواجهة:** `order-actions.ts` على الدوال الجديدة، ورسالة سعودية لكل كود خطأ جديد. `grep -rn 'from("orders")' src | grep update` فاضي.
- [x] **9. F-5:** `check-migrations.sh` يفشل لو ملف جديد اسمه أصغر من آخر ملف على `main`.

## حاجات سهل تتنسي (كل واحدة ليها اختبار)
- دوستين ورا بعض على «ادفع» ← سطر واحد. · جهازين بيدفعوا نفس الطلب سوا ← دفعة واحدة. · إلغاء طلب مقسوم كاش وشبكة ← كل جزء يرجع بطريقته. · تغيير طريقة دفع لطلب وردية امبارح ← وردية امبارح ما تتغيرش. · جهاز ساعته غلط لقدّام ← وقت السيرفر.

## الخروج
الـ 4 أوامر ناجحة · ملف الـ probe كله مرفوض · مراجعة مستقلة واحدة للـ migration · بوابة `PLAN.md`.

## اللي اتغير وقت التنفيذ
- `sent_at` جديد في `place_order`: ساعة الجهاز وقت الرفع، عشان فرق ساعة الجهاز يتصحّح لوحده.
- كاش وقته بين ورديتين والجهاز بيرفع: على الوردية المفتوحة + سطر `outside_shift`. وعلى وردية مقفولة: سطر `late_cash`.
- `ShiftNumbers`: خانة `cash_corrections` لوحدها. التقرير: `waste` و`refunds` و`net` من السيرفر، والهدر بيتطرح من الصافي.
- «اتجهز» = `preparing_at` أو `ready_at` (ينفع من جديد لجاهز على طول). الضريبة بتتحدد وقت الدفع.
