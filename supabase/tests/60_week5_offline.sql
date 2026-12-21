-- =====================================================================
-- اختبارات الأسبوع 5 (الجزء الأول): الطلب المرفوع بعد انقطاع النت، ونسخة العملاء، ومسح عميل كامل
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create temp table w6 as
select (select id from public.tenants where slug = 'karak-a') ta,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'karak-a' and t.name = 'العربة 1') truck_a,
       (select id from public.products where name = 'كرك' and category_id is null and tenant_id = (select id from public.tenants where slug = 'karak-a')) karak,
       gen_random_uuid() late, gen_random_uuid() old, gen_random_uuid() fresh;
grant select on w6 to authenticated;

-- ---------- طلب اتعمل بدون نت واترفع متأخر ----------
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- مندوب A
set role authenticated;
-- اتعمل من 20 ساعة (ممكن يكون امبارح): يتحسب على يوم الجهاز
select public.place_order(ta, jsonb_build_object('id', late, 'truck_id', truck_a, 'plate', 'OFF 1', 'device_created_at', now() - interval '20 hours',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from w6;
-- وقت جهاز غلط (من 3 أيام): يتحسب النهارده
select public.place_order(ta, jsonb_build_object('id', old, 'truck_id', truck_a, 'device_created_at', now() - interval '3 days',
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from w6;
-- اترفع مرتين (النت قطع قبل الرد): طلب واحد بس
select public.place_order(ta, jsonb_build_object('id', fresh, 'truck_id', truck_a, 'plate', 'OFF 1', 'device_created_at', now(),
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 2)))) from w6;
select public.place_order(ta, jsonb_build_object('id', fresh, 'truck_id', truck_a, 'plate', 'OFF 1', 'device_created_at', now(),
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 2)))) from w6;
reset role;

select tests.ok((select business_day from public.orders where id = (select late from w6)) = app.business_day((select ta from w6), now() - interval '20 hours'),
  'الطلب المتأخر يتحسب على يوم الجهاز');
select tests.ok((select device_created_at from public.orders where id = (select late from w6)) < now() - interval '19 hours', 'وقت الجهاز اتحفظ');
select tests.ok((select business_day from public.orders where id = (select old from w6)) = app.business_day((select ta from w6), now()),
  'وقت جهاز أقدم من 24 ساعة يتحسب النهارده');
select tests.ok((select count(*) from public.orders where id = (select fresh from w6)) = 1, 'الرفع مرتين ما يكررش الطلب');
select tests.ok((select orders_count from public.customers where plate = 'OFF1') = 2, 'الرفع مرتين ما يزوّدش عدد طلبات العميل');

-- ---------- نسخة العملاء على الجهاز ----------
select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select tests.ok(exists (select 1 from jsonb_array_elements(public.customers_snapshot(ta)) x where x ->> 'plate' = 'OFF1'), 'المندوب ياخد نسخة العملاء') from w6;
select tests.ok((select (x -> 'last_items' -> 0 ->> 'qty')::int from jsonb_array_elements(public.customers_snapshot(ta)) x where x ->> 'plate' = 'OFF1') = 2,
  'النسخة فيها أصناف آخر طلب') from w6;
select tests.ok(jsonb_array_length(public.customers_snapshot(ta, 1)) = 1, 'حد عدد العملاء شغال') from w6;
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- مندوب العربة 2
set role authenticated;
select tests.ok((select jsonb_array_length(x -> 'last_items') from jsonb_array_elements(public.customers_snapshot(ta)) x where x ->> 'plate' = 'OFF1') = 0,
  'مندوب عربة تانية ما ياخدش أصناف طلبات العربة 1') from w6;
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b'); -- مالك B
set role authenticated;
select tests.ok(public.customers_snapshot(ta) = '[]'::jsonb, 'مالك B ما ياخدش عملاء A') from w6;
reset role;

-- ---------- مسح عميل كامل (منتجات وموظفين وطلبات) ----------
create temp table gone as select gen_random_uuid() t, gen_random_uuid() truck, gen_random_uuid() prod;
insert into public.tenants (id, name, slug) select t, 'عميل يتمسح', 'gone-test' from gone;
insert into public.trucks (id, tenant_id, name) select truck, t, 'العربة 1' from gone;
insert into public.products (id, tenant_id, name, price) select prod, t, 'شاي', 3 from gone;
insert into public.memberships (tenant_id, user_id, display_name, role) select t, '00000000-0000-0000-0000-00000000000b', 'مالك', 'owner' from gone;
delete from public.tenants where id = (select t from gone);
select tests.ok(not exists (select 1 from public.tenants where slug = 'gone-test'), 'مسح العميل كله اشتغل');
select tests.ok(not exists (select 1 from public.memberships where tenant_id = (select t from gone)), 'الموظفين اتمسحوا معاه');

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

\o
\echo ALL WEEK 5 OFFLINE TESTS PASSED
