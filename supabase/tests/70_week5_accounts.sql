-- =====================================================================
-- اختبارات الأسبوع 5 (الجزء التاني): الوردية، المصاريف، الأرباح، سجل العمليات، الفاتورة
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create temp table w7 as
select (select id from public.tenants where slug = 'karak-a') ta,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'karak-a' and t.name = 'العربة 1') truck_a,
       (select id from public.products where name = 'كرك' and category_id is null and tenant_id = (select id from public.tenants where slug = 'karak-a')) karak,
       gen_random_uuid() cash1, gen_random_uuid() card1, gen_random_uuid() unpaid1;
grant select on w7 to authenticated;
create temp table sh (id uuid);
grant select, insert on sh to authenticated;

-- ---------- الوردية ----------
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- مندوب A (العربة 1)
set role authenticated;
select public.close_shift(id, 100) from public.shifts where closed_at is null; -- وردية الملفات اللي قبل
insert into sh select (public.open_shift(ta, truck_a, 100)).id from w7;
select tests.ok((select (public.open_shift(ta, truck_a, 100)).id from w7) = (select id from sh), 'فتح الوردية مرتين يرجّع نفس الوردية');
select tests.throws($$select public.open_shift(ta, truck_a, 999) from w7$$, 'فكّة تانية على وردية مفتوحة مرفوضة');
select tests.throws($$insert into public.shifts (tenant_id, truck_id, opened_by) select ta, truck_a, auth.uid() from w7$$, 'ما ينفع يفتح وردية من غير الدالة');
select tests.throws($$update public.shifts set expected_cash = 0 where id = (select id from sh)$$, 'ما ينفع يعدّل الكاش المفروض بإيده');

select public.place_order(ta, jsonb_build_object('id', cash1, 'truck_id', truck_a, 'paid', true, 'payment_method', 'cash',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 2)))) from w7;
select public.place_order(ta, jsonb_build_object('id', card1, 'truck_id', truck_a, 'paid', true, 'payment_method', 'card',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from w7;
select public.place_order(ta, jsonb_build_object('id', unpaid1, 'truck_id', truck_a,
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from w7;
reset role;

create temp table tot as
select (select total from public.orders where id = (select cash1 from w7)) cash, (select total from public.orders where id = (select card1 from w7)) card;
grant select on tot to authenticated;

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- المدير بس يشوف الأرقام قبل العدّ
set role authenticated;
select tests.ok((public.shift_summary((select id from sh)) ->> 'cash')::numeric = (select cash from tot), 'الكاش في الوردية = طلبات الكاش');
select tests.ok((public.shift_summary((select id from sh)) ->> 'card')::numeric = (select card from tot), 'الشبكة في الوردية');
select tests.ok((public.shift_summary((select id from sh)) ->> 'unpaid_count')::int = 1, 'الطلبات اللي ما اتدفعتش بتظهر');
select tests.ok((public.shift_summary((select id from sh)) ->> 'expected_cash')::numeric = 100 + (select cash from tot), 'الكاش المفروض = الفكّة + الكاش');
reset role;

-- مندوب عربة تانية والمطبخ ما يقفلوش
select tests.login('00000000-0000-0000-0000-0000000000a4');
set role authenticated;
select tests.throws($$select public.close_shift((select id from sh), 0)$$, 'مندوب عربة تانية ما يقفلش الوردية');
select tests.throws($$select public.open_shift((select ta from w7), (select truck_a from w7), 0)$$, 'مندوب عربة تانية ما يفتحش وردية العربة 1');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000a3');
set role authenticated;
select tests.throws($$select public.close_shift((select id from sh), 0)$$, 'المطبخ ما يقفلش الوردية');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select tests.ok((public.close_shift((select id from sh), 100 + (select cash from tot) - 5, 'ناقص 5') ->> 'difference')::numeric = -5, 'العجز = الموجود − المفروض');
select tests.throws($$select public.close_shift((select id from sh), 0)$$, 'الوردية المقفولة ما تتقفلش تاني');
reset role;
select tests.ok((select counted_cash from public.shifts where id = (select id from sh)) = 100 + (select cash from tot) - 5, 'الموجود اتحفظ');
select tests.ok(exists (select 1 from public.audit_log where entity = 'shift' and action = 'close' and entity_id = (select id::text from sh)), 'التقفيل في سجل العمليات');

-- ---------- المصاريف ----------
select tests.login('00000000-0000-0000-0000-0000000000a1'); -- أدمن A
set role authenticated;
insert into public.expenses (tenant_id, truck_id, category, amount, note, created_by) select ta, truck_a, 'fuel', 50, 'بنزين', auth.uid() from w7;
insert into public.expenses (tenant_id, category, amount, created_by) select ta, 'salaries', 200, auth.uid() from w7;
reset role;
select tests.ok(exists (select 1 from public.audit_log where entity = 'expenses' and action = 'insert'), 'المصروف في سجل العمليات');

select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select tests.throws($$insert into public.expenses (tenant_id, category, amount, created_by) select ta, 'fuel', 10, auth.uid() from w7$$, 'المندوب ما يضيفش مصروف');
select tests.throws($$select public.profit_report((select ta from w7), current_date, current_date)$$, 'المندوب ما يشوفش الأرباح');
reset role;

-- ---------- الأرباح: مطابقة لحساب يدوي ----------
create temp table manual as
select coalesce(sum(total) filter (where payment_status = 'paid'), 0) revenue,
       coalesce(sum(cost_total) filter (where payment_status = 'paid' and status <> 'cancelled'), 0) cost,
       count(*) filter (where status <> 'cancelled') orders,
       coalesce(sum(total) filter (where payment_status = 'paid' and payment_method = 'cash'), 0) cash
from public.orders where tenant_id = (select ta from w7) and business_day = app.business_day((select ta from w7), now());
create temp table manual_truck as
select coalesce(sum(total) filter (where payment_status = 'paid'), 0) revenue
from public.orders where tenant_id = (select ta from w7) and truck_id = (select truck_a from w7) and business_day = app.business_day((select ta from w7), now());
grant select on manual, manual_truck to authenticated;

select tests.login('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
create temp table rep as select public.profit_report(ta, app.business_day(ta, now()), app.business_day(ta, now())) r from w7;
create temp table rep_truck as select public.profit_report(ta, app.business_day(ta, now()), app.business_day(ta, now()), truck_a) r from w7;
select tests.ok((select (r ->> 'revenue')::numeric from rep) = (select revenue from manual), 'الإيراد = مجموع المدفوع');
select tests.ok((select (r ->> 'cost')::numeric from rep) = (select cost from manual), 'التكلفة = تكلفة المباع وقت البيع');
select tests.ok((select (r ->> 'expenses')::numeric from rep) = 250, 'المصاريف = 50 + 200');
select tests.ok((select (r ->> 'orders')::int from rep) = (select orders from manual), 'عدد الطلبات من غير الملغي');
select tests.ok((select (r -> 'by_method' ->> 'cash')::numeric from rep) = (select cash from manual), 'الكاش في التقرير');
select tests.ok((select (r ->> 'vat')::numeric from rep) = 0, 'من غير رقم ضريبي: مفيش ضريبة');
select tests.ok((select jsonb_array_length(r -> 'top_products') from rep) > 0, 'أكثر المنتجات');
select tests.ok((select jsonb_array_length(r -> 'days') from rep) = 1, 'يوم واحد في السلسلة');
select tests.ok((select (r ->> 'revenue')::numeric from rep_truck) = (select revenue from manual_truck), 'فلتر العربة');
select tests.ok((select (r ->> 'expenses')::numeric from rep_truck) = 50, 'مصاريف العربة بس (من غير الرواتب العامة)');
select tests.throws($$select public.profit_report((select ta from w7), current_date, current_date - 1)$$, 'فترة غلط مرفوضة');
reset role;

-- ---------- الفاتورة ----------
select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select tests.throws($$select public.issue_invoice((select unpaid1 from w7))$$, 'ما فيش فاتورة لطلب ما اتدفعش');
select tests.ok((select (public.issue_invoice(cash1)).id from w7) = (select (public.issue_invoice(cash1)).id from w7), 'الفاتورة تتعمل مرة وحدة');
select tests.ok((select (public.issue_invoice(cash1)).qr_tlv from w7) is null, 'من غير رقم ضريبي: مفيش QR');
reset role;

select tests.throws($$update public.tenants set vat_number = '123' where slug = 'karak-a'$$, 'رقم ضريبي غلط مرفوض');
update public.tenants set vat_number = '300000000000003' where slug = 'karak-a';

select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
-- البيع بعد التسجيل بس هو اللي عليه ضريبة
create temp table inv as select public.issue_invoice((public.place_order(ta, jsonb_build_object('id', gen_random_uuid(), 'truck_id', truck_a, 'paid', true, 'payment_method', 'card',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1))))).id) i from w7;
reset role;
select tests.ok((select (i).number from inv) = (select (public.issue_invoice((select cash1 from w7))).number) + 1, 'أرقام الفواتير متسلسلة');
select tests.ok((select (i).vat from inv) = round((select (i).total from inv) * 15 / 115, 2), 'الضريبة 15% من السعر الشامل');
select tests.ok(get_byte(decode((select (i).qr_tlv from inv), 'base64'), 0) = 1, 'QR يبدأ بالحقل 1 (اسم البائع)');
select tests.ok(convert_from(substring(decode((select (i).qr_tlv from inv), 'base64') from 3 for get_byte(decode((select (i).qr_tlv from inv), 'base64'), 1)), 'UTF8')
  = (select name from public.tenants where slug = 'karak-a'), 'اسم البائع في QR بالعربي');
select tests.ok(position(convert_to('300000000000003', 'UTF8') in decode((select (i).qr_tlv from inv), 'base64')) > 0, 'الرقم الضريبي في QR');

select tests.login('00000000-0000-0000-0000-00000000000b'); -- مالك B
set role authenticated;
select tests.throws($$select public.issue_invoice((select card1 from w7))$$, 'مالك B ما يطلعش فاتورة لطلب A');
reset role;
update public.tenants set vat_number = null where slug = 'karak-a';

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

\o
\echo ALL WEEK 5 ACCOUNTS TESTS PASSED
