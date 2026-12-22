-- =====================================================================
-- السيارة بعد الطلب: النوع واللون بس، من موظف على نفس العربة، ومن غير ما الفلوس تتلمس
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
insert into auth.users (id, email) select ('c4000000-0000-0000-0000-00000000097' || g)::uuid, 'car' || g || '@test' from generate_series(0, 3) g;
select tests.login('c4000000-0000-0000-0000-000000000970');
set role authenticated;
select public.create_tenant('عربة السيارات', 'car-a', 'other', 'المالك');
reset role;
drop table if exists c;
create temp table c as select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() p, 'c4000000-0000-0000-0000-000000000101'::uuid o, 'c4000000-0000-0000-0000-000000000102'::uuid x from public.tenants t where slug = 'car-a';
grant select on c to authenticated;
insert into public.products (id, tenant_id, name, price, cost) select p, t, 'كرك', 5, 1 from c;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, 'c4000000-0000-0000-0000-000000000971'::uuid, 'سعد', 'runner'::app.member_role, k from c union all select t, 'c4000000-0000-0000-0000-000000000972', 'مطبخ', 'kitchen', k from c;
create function tests.car_order(i uuid, extra jsonb) returns void language sql as $$
  select public.place_order(t, jsonb_build_object('id', i, 'truck_id', k, 'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', 1))) || extra) from c $$;

select tests.login('c4000000-0000-0000-0000-000000000971');
set role authenticated;
select tests.car_order(o, '{"plate": "حلم4821"}'), tests.car_order(x, '{}') from c;
reset role;
create temp table before as select to_jsonb(q) - array['car_type', 'car_color', 'updated_at'] j from public.orders q, c where q.id = c.o;
set role authenticated;
select public.set_order_car(o, '  كامري ', 'أبيض') from c;
reset role;
select tests.ok((select q.car_type = 'كامري' and q.car_color = 'أبيض' and to_jsonb(q) - array['car_type', 'car_color', 'updated_at'] = (select j from before) from public.orders q, c where q.id = c.o), 'السيارة اتحددت بعد الطلب، وباقي الطلب زي ما هو');
set role authenticated;
select public.set_order_car(o, repeat('س', 80), '') from c;
select tests.ok((select length(q.car_type) = 30 and q.car_color is null from public.orders q, c where q.id = c.o), 'اسم حر، بحد 30 حرف، واللون يتمسح');
select public.set_order_car(o, 'كامري', '') from c;
select public.cancel_order(x, 'مشي', null) from c;
select tests.throws(format('select public.set_order_car(%L, ''كامري'', '''')', x), 'الطلب الملغي مقفول') from c;
reset role;
select tests.ok((select u.car_type = 'كامري' and u.car_color = 'أبيض' from public.customers u, c where u.tenant_id = c.t), 'العميل المعروف تتحفظ سيارته للمرة الجاية');
select tests.login('c4000000-0000-0000-0000-000000000972');
set role authenticated;
select tests.throws(format('select public.set_order_car(%L, ''x'', '''')', o), 'المطبخ ما يغيّرش السيارة') from c;
reset role;
select tests.login('c4000000-0000-0000-0000-000000000973');
set role authenticated;
select tests.throws(format('select public.set_order_car(%L, ''x'', '''')', o), 'ولا حد من بره العربة') from c;
reset role;
select set_config('request.jwt.claims', '', false);
\o
\echo ALL ORDER CAR TESTS PASSED
