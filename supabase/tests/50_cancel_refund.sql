-- =====================================================================
-- اختبارات الإلغاء: سجل العميل يتعدّل، والمدير يحدد لو الفلوس اترجعت
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create temp table w5 as
select (select id from public.tenants where slug = 'karak-a') ta,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'karak-a' and t.name = 'العربة 1') truck_a,
       (select id from public.products where name = 'كرك' and category_id is null and tenant_id = (select id from public.tenants where slug = 'karak-a')) karak,
       gen_random_uuid() paid_refund, gen_random_uuid() paid_keep, gen_random_uuid() unpaid, gen_random_uuid() runner_paid;
grant select on w5 to authenticated;

-- عميل جديد بثلاث طلبات: اتنين مدفوعين وواحد لأ
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- مندوب A
set role authenticated;
select public.place_order(ta, jsonb_build_object('id', paid_refund, 'truck_id', truck_a, 'plate', 'REF 1', 'paid', true, 'payment_method', 'cash',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 2)))) from w5;
select public.place_order(ta, jsonb_build_object('id', paid_keep, 'truck_id', truck_a, 'plate', 'REF 1', 'paid', true, 'payment_method', 'card',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from w5;
select public.place_order(ta, jsonb_build_object('id', unpaid, 'truck_id', truck_a, 'plate', 'REF 1',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from w5;
reset role;

create temp table money as
select (select total from public.orders where id = (select paid_refund from w5)) t_refund,
       (select total from public.orders where id = (select paid_keep from w5)) t_keep;
grant select on money to authenticated;
select tests.ok((select orders_count from public.customers where plate = 'REF1') = 3, 'قبل الإلغاء: 3 طلبات');
select tests.ok((select total_paid from public.customers where plate = 'REF1') = (select t_refund + t_keep from money), 'قبل الإلغاء: المدفوع = الطلبين المدفوعين');

-- المندوب: يلغي غير المدفوع، وما يقدرش يعمل «اترجّع»
select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
update public.orders set status = 'cancelled', cancel_reason = 'العميل مشي' where id = (select unpaid from w5);
select tests.ok((select orders_count from public.customers where plate = 'REF1') = 2, 'إلغاء غير المدفوع ينقّص عدد الطلبات');
select tests.throws($$update public.orders set status = 'cancelled', cancel_reason = 'x', payment_status = 'refunded' where id = (select paid_refund from w5)$$,
  'المندوب ما يرجّع فلوس');
reset role;

-- المدير: يلغي ويرجّع الفلوس
select tests.login('00000000-0000-0000-0000-0000000000a1'); -- أدمن A
set role authenticated;
select tests.throws($$update public.orders set payment_status = 'refunded' where id = (select paid_refund from w5)$$, '«اترجّع» من غير إلغاء مرفوض');
update public.orders set status = 'cancelled', cancel_reason = 'اتأخر', payment_status = 'refunded' where id = (select paid_refund from w5);
select tests.ok((select payment_status::text from public.orders where id = (select paid_refund from w5)) = 'refunded', 'الطلب اتعلم «اترجّع»');
select tests.ok((select total_paid from public.customers where plate = 'REF1') = (select t_keep from money), 'المدفوع اتنقص بقيمة الطلب المرتجع');
select tests.ok((select orders_count from public.customers where plate = 'REF1') = 1, 'عدد الطلبات اتنقص');

-- المدير: يلغي من غير ما يرجّع (العميل دفع ومشي)
update public.orders set status = 'cancelled', cancel_reason = 'العميل دفع ومشي' where id = (select paid_keep from w5);
select tests.ok((select payment_status from public.orders where id = (select paid_keep from w5)) = 'paid', 'الإلغاء من غير إرجاع يسيبه مدفوع');
select tests.ok((select total_paid from public.customers where plate = 'REF1') = (select t_keep from money), 'المدفوع فضل زي ما هو');
select tests.ok((select orders_count from public.customers where plate = 'REF1') = 0, 'عدد الطلبات صفر بعد إلغاء الكل');
select tests.ok(public.customer_lookup((select ta from w5), 'REF 1') -> 'last_items' = '[]'::jsonb, '«كرّر آخر طلب» يتجاهل الملغي');
select tests.throws($$update public.orders set payment_status = 'refunded' where id = (select paid_keep from w5)$$, 'الطلب الملغي مقفول، ما يترجعش بعدين');
reset role;

select tests.ok((select data ->> 'refunded' from public.audit_log where entity_id = (select paid_refund::text from w5) and action = 'cancel') = 'true',
  'سجل العمليات فيه إن الفلوس اترجعت');

-- المندوب ما يلغيش طلب مدفوع خالص
select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select public.place_order(ta, jsonb_build_object('id', runner_paid, 'truck_id', truck_a, 'paid', true, 'payment_method', 'cash',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from w5;
select tests.throws($$update public.orders set status = 'cancelled', cancel_reason = 'x' where id = (select runner_paid from w5)$$, 'المندوب ما يلغي طلب مدفوع');
reset role;

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

\o
\echo ALL CANCEL/REFUND TESTS PASSED
