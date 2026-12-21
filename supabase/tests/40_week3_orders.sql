-- =====================================================================
-- اختبارات الأسبوع 3: العميل باللوحة، الدفع، التسليم، تكلفة وقت البيع
-- تشتغل بعد 10 و 20 و 30
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create temp table w4 as
select (select id from public.tenants where slug = 'karak-a') ta,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'karak-a' and t.name = 'العربة 1') truck_a,
       (select id from public.products where name = 'كرك' and category_id is null and tenant_id = (select id from public.tenants where slug = 'karak-a')) karak,
       (select id from public.products where name = 'كرك زعفران' and tenant_id = (select id from public.tenants where slug = 'karak-a')) saffron,
       gen_random_uuid() o1, gen_random_uuid() o2, gen_random_uuid() bank;
grant select on w4 to authenticated;
insert into public.bank_accounts (id, tenant_id, label, account) select bank, ta, 'الراجحي', 'SA0000000000000000000000' from w4;

-- ---------- العميل باللوحة ----------
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- مندوب A (العربة 1)
set role authenticated;
select tests.ok(public.customer_lookup(ta, 'ZZZ 9999') is null, 'لوحة جديدة = مفيش سجل') from w4;
select public.place_order(ta, jsonb_build_object('id', o1, 'truck_id', truck_a, 'plate', 'ابج 1234', 'car_type', 'كامري', 'car_color', 'أبيض',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 2, 'sugar', 'extra', 'note', 'خفيف'),
                             jsonb_build_object('product_id', saffron, 'qty', 1)))) from w4;
select tests.ok((public.customer_lookup(ta, ' ابج  1234 ') ->> 'orders_count')::int = 1, 'اللوحة بمسافات تلاقي نفس العميل') from w4;
select tests.ok((public.customer_lookup(ta, 'ابج1234') ->> 'car_type') = 'كامري', 'نوع السيارة اتحفظ مع العميل') from w4;
select tests.ok(jsonb_array_length(public.customer_lookup(ta, 'ابج1234') -> 'last_items') = 2, 'آخر طلب فيه صنفين') from w4;
select tests.ok((select (x ->> 'sugar') from jsonb_array_elements(public.customer_lookup(ta, 'ابج1234') -> 'last_items') x where x ->> 'name' = 'كرك') = 'extra',
  'السكر محفوظ في آخر طلب') from w4;
select tests.ok((select (x ->> 'note') from jsonb_array_elements(public.customer_lookup(ta, 'ابج1234') -> 'last_items') x where x ->> 'name' = 'كرك') = 'خفيف',
  'الملاحظة محفوظة في آخر طلب') from w4;
reset role;

-- مالك B ما يشوف عملاء A
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.ok(public.customer_lookup(ta, 'ابج1234') is null, 'مالك B ما يشوف عميل A باللوحة') from w4;
reset role;

-- مندوب العربة 2 ما يشوف آخر طلب من العربة 1 (بس يشوف إن العميل موجود)
select tests.login('00000000-0000-0000-0000-0000000000a4');
set role authenticated;
select tests.ok(jsonb_array_length(public.customer_lookup(ta, 'ابج1234') -> 'last_items') = 0, 'مندوب عربة ثانية ما يشوف أصناف طلب عربة 1') from w4;
reset role;

-- ---------- الدفع والتسليم ----------
select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
update public.orders set status = 'ready' where id = (select o1 from w4);
select tests.throws($$update public.orders set status = 'delivered' where id = (select o1 from w4)$$, 'ما ينفع تسليم قبل الدفع');
update public.orders set payment_status = 'paid', payment_method = 'transfer', bank_account_id = (select bank from w4) where id = (select o1 from w4);
select tests.ok((select bank_account_id from public.orders where id = (select o1 from w4)) = (select bank from w4), 'التحويل اتسجّل على الحساب المحدد');
update public.orders set status = 'delivered' where id = (select o1 from w4);
select tests.ok((select status from public.orders where id = (select o1 from w4)) = 'delivered', 'التسليم بعد الدفع');
reset role;

-- ---------- تكلفة وقت البيع ----------
update public.products set cost = 9 where id = (select karak from w4);
select tests.ok((select unit_cost from public.order_items where order_id = (select o1 from w4) and name = 'كرك') <> 9,
  'تغيير التكلفة بعدين ما يغيّر تكلفة الطلب القديم');
select tests.ok((select cost_total from public.orders where id = (select o1 from w4)) =
  (select sum(qty * unit_cost) from public.order_items where order_id = (select o1 from w4)), 'تكلفة الطلب = مجموع تكلفة أصنافه وقت البيع');

-- ---------- الإلغاء ----------
select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select public.place_order(ta, jsonb_build_object('id', o2, 'truck_id', truck_a, 'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from w4;
select tests.throws($$update public.orders set status = 'cancelled' where id = (select o2 from w4)$$, 'الإلغاء لازم سبب');
update public.orders set status = 'cancelled', cancel_reason = 'العميل مشي' where id = (select o2 from w4);
select tests.ok((select cancelled_by from public.orders where id = (select o2 from w4)) = auth.uid(), 'اسم اللي ألغى اتسجّل');
reset role;

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

\o
\echo ALL WEEK 3 TESTS PASSED
