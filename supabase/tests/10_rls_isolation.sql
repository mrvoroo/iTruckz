-- =====================================================================
-- اختبارات الحماية: عزل العربات، الصلاحيات، وقواعد الطلبات
-- أي فشل يوقف السكربت (ON_ERROR_STOP) ويطلع رسالة FAIL
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create schema if not exists tests;
grant usage on schema tests to authenticated, anon;

create or replace function tests.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, false)
$$;
create or replace function tests.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok  %', msg;
end $$;
-- لازم الأمر يفشل (بالصلاحية أو بقاعدة)
create or replace function tests.throws(q text, msg text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    raise notice 'ok  % (%)', msg, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % — المفروض يفشل', msg;
end $$;
-- عدد الصفوف اللي يقدر يشوفها المستخدم الحالي
create or replace function tests.cnt(q text) returns bigint language plpgsql as $$
declare n bigint; begin execute 'select count(*) from (' || q || ') x' into n; return n; end $$;
grant execute on all functions in schema tests to authenticated, anon;

-- المستخدمين: مالكين لعربتين، وأدمن ومندوب ومطبخ لعربة A
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner-a@test'),
  ('00000000-0000-0000-0000-00000000000b', 'owner-b@test'),
  ('00000000-0000-0000-0000-0000000000a1', 'admin-a@test'),
  ('00000000-0000-0000-0000-0000000000a2', 'runner-a@test'),
  ('00000000-0000-0000-0000-0000000000a3', 'kitchen-a@test'),
  ('00000000-0000-0000-0000-0000000000a4', 'runner-a-truck2@test');

-- ---------- التسجيل ----------
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.ok(public.slug_available('karak-a'), 'الرابط karak-a متاح');
select tests.ok(not public.slug_available('app'), 'الرابط app محجوز');
select tests.ok(not public.slug_available('A_b'), 'رابط بحروف غلط مرفوض');
select public.create_tenant('كرك A', 'karak-a', 'tea_karak', 'أبو أحمد');
select tests.ok(not public.slug_available('karak-a'), 'الرابط ما عاد متاح بعد التسجيل');
select tests.throws($$select public.create_tenant('ثاني', 'karak-b2', 'tea_karak', 'x')$$, 'المالك ما يسجّل عميل ثاني بنفس الحساب');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.throws($$select public.create_tenant('ثاني', 'karak-a', 'tea_karak', 'x')$$, 'ما ينفع نفس الرابط مرتين');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select public.create_tenant('قهوة B', 'coffee-b', 'coffee', 'أبو بدر');
reset role;

-- نجهّز بيانات A بصلاحيات النظام
create temp table ids as
select (select id from public.tenants where slug = 'karak-a') ta,
       (select id from public.tenants where slug = 'coffee-b') tb,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'karak-a') truck_a,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'coffee-b') truck_b;
grant select on ids to authenticated;
insert into public.trucks (tenant_id, name) select ta, 'العربة 2' from ids;
alter table ids add column truck_a2 uuid;
update ids set truck_a2 = (select id from public.trucks where name = 'العربة 2');

insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select ta, '00000000-0000-0000-0000-0000000000a1'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from ids union all
select ta, '00000000-0000-0000-0000-0000000000a2'::uuid, 'مندوب', 'runner', truck_a from ids union all
select ta, '00000000-0000-0000-0000-0000000000a3'::uuid, 'مطبخ', 'kitchen', truck_a from ids union all
select ta, '00000000-0000-0000-0000-0000000000a4'::uuid, 'مندوب 2', 'runner', truck_a2 from ids;

insert into public.products (id, tenant_id, name, price, cost, has_sugar)
select '11111111-1111-1111-1111-111111111111'::uuid, ta, 'كرك', 3::numeric, 1::numeric, true from ids union all
select '22222222-2222-2222-2222-222222222222'::uuid, tb, 'لاتيه', 15, 5, false from ids;

-- ---------- العزل بين العملاء ----------
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.ok(tests.cnt('select * from public.tenants') = 1, 'مالك B يشوف عميله بس');
select tests.ok(tests.cnt('select * from public.products') > 1, 'مالك B يشوف منتجاته (القالب + لاتيه)');
select tests.ok(tests.cnt($$select * from public.products where tenant_id <> (select tb from ids)$$) = 0, 'مالك B يشوف منتجاته بس');
select tests.ok(tests.cnt($$select * from public.memberships where tenant_id = (select ta from ids)$$) = 0, 'مالك B ما يشوف موظفين A');
select tests.throws($$insert into public.products (tenant_id, name, price) select ta, 'اختراق', 1 from ids$$, 'مالك B ما يقدر يضيف منتج عند A');
update public.products set price = 0 where id = '11111111-1111-1111-1111-111111111111';
reset role;
select tests.ok((select price from public.products where id = '11111111-1111-1111-1111-111111111111') = 3, 'تعديل B على منتج A ما أثّر');

set role authenticated;
select tests.throws($$select public.place_order((select ta from ids), jsonb_build_object('id', gen_random_uuid(), 'truck_id', (select truck_a from ids), 'items', jsonb_build_array(jsonb_build_object('product_id', '11111111-1111-1111-1111-111111111111'))))$$, 'مالك B ما يقدر يسوي طلب عند A');
select tests.throws($$update public.tenants set plan = 'fleet'$$, 'العميل ما يقدر يغيّر باقته');
select tests.throws($$update public.tenants set status = 'active'$$, 'العميل ما يقدر يفعّل اشتراكه بنفسه');
select tests.throws($$insert into public.subscriptions (tenant_id, plan, period_start, period_end, amount, method) select tb, 'pro', current_date, current_date + 30, 0, 'x' from ids$$, 'العميل ما يقدر يضيف اشتراك لنفسه');
reset role;

-- ---------- الطلبات ----------
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- مندوب A على العربة 1
set role authenticated;
select public.place_order((select ta from ids), jsonb_build_object(
  'id', 'aaaaaaaa-0000-0000-0000-000000000001', 'truck_id', (select truck_a from ids),
  'plate', 'أ ب ج 123', 'car_type', 'كامري', 'payment_method', 'later',
  'items', jsonb_build_array(jsonb_build_object('product_id', '11111111-1111-1111-1111-111111111111', 'qty', 2, 'sugar', 'extra'))));
select tests.ok((select total from public.orders where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 6, 'الإجمالي محسوب من سعر السيرفر (2 × 3)');
select tests.ok((select number from public.orders where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 1, 'رقم أول طلب اليوم = 1');
-- نفس الطلب انرفع مرة ثانية بعد رجوع النت
select public.place_order((select ta from ids), jsonb_build_object(
  'id', 'aaaaaaaa-0000-0000-0000-000000000001', 'truck_id', (select truck_a from ids),
  'items', jsonb_build_array(jsonb_build_object('product_id', '11111111-1111-1111-1111-111111111111', 'qty', 5))));
select tests.ok(tests.cnt($$select * from public.orders where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$) = 1, 'الرفع المكرر ما كرر الطلب');
select tests.ok(tests.cnt($$select * from public.order_items where order_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$) = 1, 'الرفع المكرر ما كرر الأصناف');
select tests.ok((select orders_count from public.customers where plate = 'أبج123') = 1, 'العميل انحفظ باللوحة (بدون مسافات) وعداده 1');
select tests.throws($$select public.place_order((select ta from ids), jsonb_build_object('id', gen_random_uuid(), 'truck_id', (select truck_a2 from ids), 'items', jsonb_build_array(jsonb_build_object('product_id', '11111111-1111-1111-1111-111111111111'))))$$, 'المندوب ما يقدر يطلب على عربة ثانية');
select tests.throws($$select public.place_order((select ta from ids), jsonb_build_object('id', gen_random_uuid(), 'truck_id', (select truck_a from ids), 'items', jsonb_build_array(jsonb_build_object('product_id', '22222222-2222-2222-2222-222222222222'))))$$, 'ما ينفع منتج عميل ثاني في الطلب');
select tests.throws($$insert into public.orders (id, tenant_id, truck_id, created_by) select gen_random_uuid(), ta, truck_a, auth.uid() from ids$$, 'الطلب ما ينحفظ مباشرة بدون place_order');
select tests.throws($$update public.orders set status = 'delivered' where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'ما ينفع تسليم قبل الجاهزية والدفع');
select tests.throws($$update public.orders set total = 1 where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'ما ينفع تعديل إجمالي الطلب');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- مندوب العربة 2
set role authenticated;
select tests.ok(tests.cnt('select * from public.orders') = 0, 'مندوب العربة 2 ما يشوف طلبات العربة 1');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a3'); -- المطبخ
set role authenticated;
select tests.ok(tests.cnt('select * from public.orders') = 1, 'المطبخ يشوف طلبات عربته');
update public.orders set status = 'preparing' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.orders set status = 'ready' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.ok((select ready_at is not null from public.orders where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'المطبخ جهّز الطلب ووقت الجاهزية انحفظ');
select tests.throws($$update public.orders set payment_status = 'paid', payment_method = 'cash' where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'المطبخ ما يقبض');
select tests.throws($$select public.place_order((select ta from ids), jsonb_build_object('id', gen_random_uuid(), 'truck_id', (select truck_a from ids), 'items', jsonb_build_array(jsonb_build_object('product_id', '11111111-1111-1111-1111-111111111111'))))$$, 'المطبخ ما يسوي طلبات');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- المندوب يقبض ويسلّم
set role authenticated;
select tests.throws($$update public.orders set payment_status = 'paid' where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'الدفع لازم معه طريقة');
update public.orders set payment_status = 'paid', payment_method = 'cash' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.ok((select total_paid from public.customers where plate = 'أبج123') = 6, 'المدفوع انضاف لسجل العميل');
select tests.throws($$update public.orders set status = 'cancelled', cancel_reason = 'غلط' where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'المندوب ما يلغي طلب مدفوع');
select tests.throws($$update public.orders set payment_status = 'unpaid' where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'المندوب ما يرجّع الدفع');
update public.orders set status = 'delivered' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.throws($$update public.orders set status = 'new' where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'الطلب المسلّم مقفول');
reset role;

-- ---------- الأدمن والموظفين ----------
select tests.login('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select tests.ok(tests.cnt('select * from public.orders') = 1, 'الأدمن يشوف طلبات كل العربات');
select tests.ok(tests.cnt($$select * from public.audit_log where entity = 'order'$$) >= 1, 'تغيير الدفع انسجل في سجل العمليات');
select tests.throws($$insert into public.memberships (tenant_id, user_id, display_name, role) select ta, '00000000-0000-0000-0000-0000000000a4'::uuid, 'x', 'owner' from ids$$, 'الأدمن ما يسوي مالك');
update public.memberships set role = 'admin' where role = 'owner';
reset role;
select tests.ok((select count(*) from public.memberships m join ids on m.tenant_id = ids.ta where role = 'owner') = 1, 'الأدمن ما قدر يغيّر صلاحية المالك');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$update public.memberships set role = 'admin' where role = 'owner'$$, 'ما ينفع نشيل آخر مالك');
select tests.ok(tests.cnt('select * from public.expenses') = 0, 'المالك يشوف مصاريفه');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select tests.ok(tests.cnt('select * from public.audit_log') = 0, 'المندوب ما يشوف سجل العمليات');
select tests.throws($$insert into public.expenses (tenant_id, category, amount, created_by) select ta, 'fuel', 50, auth.uid() from ids$$, 'المندوب ما يضيف مصاريف');
reset role;

-- ---------- بدون تسجيل دخول ----------
select set_config('request.jwt.claims', '', false);
set role anon;
select tests.throws('select * from public.tenants', 'الزائر ما يقرا أي جدول');
select tests.ok(public.slug_available('new-truck'), 'الزائر يقدر يتأكد من توفّر الرابط');
reset role;

\o
\echo ALL RLS TESTS PASSED
