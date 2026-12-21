-- =====================================================================
-- اختبارات الأسبوع 2: قوالب المنيو، حد محاولات الـ PIN، الأجهزة
-- تشتغل بعد 10_rls_isolation.sql (تستخدم العملاء karak-a و coffee-b)
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

grant usage on schema tests to service_role;
grant execute on all functions in schema tests to service_role;

create temp table w2 as
select (select id from public.tenants where slug = 'karak-a') ta,
       (select id from public.tenants where slug = 'coffee-b') tb,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'karak-a' and t.name = 'العربة 1') truck_a,
       (select m.id from public.memberships m where m.user_id = '00000000-0000-0000-0000-0000000000a2') runner_m,
       null::uuid device_a;
grant select on w2 to authenticated, service_role;

-- ---------- قوالب المنيو ----------
select tests.ok((select count(*) from public.products p, w2 where p.tenant_id = w2.ta and p.category_id is not null) = 8, 'شاي وكرك: 8 منتجات من القالب');
select tests.ok((select count(*) from public.categories c, w2 where c.tenant_id = w2.ta) = 2, 'شاي وكرك: تصنيفين');
select tests.ok((select count(*) from public.products p, w2 where p.tenant_id = w2.tb and p.category_id is not null) = 8, 'قهوة: 8 منتجات من القالب');
select tests.ok((select count(*) from public.products p, w2 where p.tenant_id in (w2.ta, w2.tb) and p.category_id is null) = 2,
  'كل منتجات القالب لها تصنيف (اللي من غير تصنيف هما منتجات الاختبار بس)');
select tests.ok((select bool_and(p.cost = round(p.price * 0.35, 2)) from public.products p, w2 where p.tenant_id = w2.ta and p.category_id is not null), 'التكلفة التقديرية 35%');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'owner-c@test');
select tests.login('00000000-0000-0000-0000-0000000000c1');
set role authenticated;
select public.create_tenant('عربة C', 'other-c', 'other', 'أبو سالم');
select tests.ok(tests.cnt('select id from public.products') = 0, 'نشاط «غيره» يبدأ بمنيو فاضي');
reset role;

-- المالك يعدّل سعر منتج من القالب
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
update public.products set price = 4 where name = 'شاي عدني' and tenant_id = (select ta from w2);
select tests.ok((select price from public.products where name = 'شاي عدني' and tenant_id = (select ta from w2)) = 4, 'المالك يعدّل سعر منتج القالب');
reset role;

-- الموظف ما يقدر يسجّل عميل جديد بحسابه
select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select tests.throws($$select public.create_tenant('اختراق', 'runner-own', 'coffee', 'x')$$, 'الموظف ما يسجّل عميل جديد');
select tests.throws($$select app.seed_menu((select tb from w2), 'coffee')$$, 'المستخدم ما يشغّل قالب المنيو بنفسه');
reset role;

-- ---------- الأجهزة ----------
select tests.login('00000000-0000-0000-0000-0000000000a1'); -- أدمن A
set role authenticated;
insert into public.devices (tenant_id, truck_id, name, token_hash, created_by)
select ta, truck_a, 'جوال العربة', 'hash-a', auth.uid() from w2;
select tests.ok(tests.cnt('select * from public.devices') = 1, 'الأدمن يربط جهاز ويشوفه');
select tests.throws($$update public.devices set token_hash = 'stolen'$$, 'ما ينفع تغيير مفتاح الجهاز');
update public.devices set name = 'تابلت العربة';
select tests.ok((select name from public.devices limit 1) = 'تابلت العربة', 'الأدمن يغيّر اسم الجهاز');
reset role;
update w2 set device_a = (select id from public.devices where token_hash = 'hash-a');

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- مندوب A
set role authenticated;
select tests.ok(tests.cnt('select * from public.devices') = 0, 'المندوب ما يشوف الأجهزة');
select tests.throws($$insert into public.devices (tenant_id, truck_id, name, token_hash) select ta, truck_a, 'x', 'hash-x' from w2$$, 'المندوب ما يربط جهاز');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b'); -- مالك B
set role authenticated;
select tests.ok(tests.cnt('select * from public.devices') = 0, 'مالك B ما يشوف أجهزة A');
select tests.throws($$insert into public.devices (tenant_id, truck_id, name, token_hash) select ta, truck_a, 'x', 'hash-y' from w2$$, 'مالك B ما يربط جهاز عند A');
reset role;

-- ---------- حد محاولات الـ PIN ----------
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws('select * from public.pin_attempts', 'المستخدم ما يقرا عداد المحاولات');
select tests.throws($$select public.register_pin_result((select runner_m from w2), (select device_a from w2), true)$$, 'المستخدم ما يصفّر عداد المحاولات');
select tests.throws($$select public.pin_locked_until((select runner_m from w2), (select device_a from w2))$$, 'المستخدم ما يستعلم عن القفل');
reset role;

select set_config('request.jwt.claims', '', false);
set role service_role;
select tests.ok(public.register_pin_result(runner_m, device_a, false) is null, 'محاولة غلط 1: بدون قفل') from w2;
select public.register_pin_result(runner_m, device_a, false) from w2;
select public.register_pin_result(runner_m, device_a, false) from w2;
select tests.ok(public.register_pin_result(runner_m, device_a, false) is null, 'محاولة غلط 4: لسه بدون قفل') from w2;
select tests.ok(public.register_pin_result(runner_m, device_a, false) > now() + interval '14 minutes', 'محاولة غلط 5: قفل 15 دقيقة') from w2;
select tests.ok(public.pin_locked_until(runner_m, device_a) is not null, 'الموظف مقفول على الجهاز') from w2;
reset role;

-- القفل يخلص بعد الوقت
update public.pin_attempts set locked_until = now() - interval '1 second';
set role service_role;
select tests.ok(public.pin_locked_until(runner_m, device_a) is null, 'القفل يخلص بعد 15 دقيقة') from w2;
select tests.ok(public.register_pin_result(runner_m, device_a, false) is null, 'بعد القفل العداد يبدأ من جديد') from w2;
select tests.ok(public.register_pin_result(runner_m, device_a, true) is null, 'الدخول الصح يصفّر العداد') from w2;
reset role;
select tests.ok(not exists (select 1 from public.pin_attempts), 'العداد اتمسح بعد الدخول الصح');
select tests.ok((select last_seen_at from public.devices where token_hash = 'hash-a') is not null, 'آخر ظهور للجهاز اتسجّل');

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

\o
\echo ALL WEEK 2 TESTS PASSED
