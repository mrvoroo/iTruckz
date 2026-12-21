-- =====================================================================
-- اختبارات بقية الأسبوع 2: الاشتراك، حد العربات، المنيو
-- تشتغل بعد 10 و 20 (العملاء karak-a و coffee-b و other-c)
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create temp table w3 as
select (select id from public.tenants where slug = 'karak-a') ta,
       (select id from public.tenants where slug = 'coffee-b') tb,
       (select id from public.tenants where slug = 'other-c') tc,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'karak-a' and t.name = 'العربة 1') truck_a,
       (select id from public.products where name = 'كرك' and tenant_id = (select id from public.tenants where slug = 'karak-a') and category_id is null) karak;
grant select on w3 to authenticated;

-- ---------- الاشتراك ----------
select tests.ok(app.tenant_active(ta), 'العميل في التجربة يقدر يبيع') from w3;

-- التجربة خلصت ← ما ينفع طلب جديد
update public.tenants set trial_ends_at = now() - interval '1 minute' where slug = 'karak-a';
select tests.ok(not app.tenant_active(ta), 'التجربة خلصت = الاشتراك موقوف') from w3;
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- مندوب A
set role authenticated;
select tests.throws($$select public.place_order((select ta from w3), jsonb_build_object('id', gen_random_uuid(), 'truck_id', (select truck_a from w3),
  'items', jsonb_build_array(jsonb_build_object('product_id', (select karak from w3), 'qty', 1))))$$, 'بعد نهاية التجربة ما ينفع طلب جديد');
reset role;

-- المالك لسه يقدر يعدّل المنيو
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
update public.products set price = 3.5 where id = (select karak from w3);
select tests.ok((select price from public.products where id = (select karak from w3)) = 3.5, 'بعد نهاية التجربة المالك لسه يعدّل المنيو');
reset role;

-- التفعيل يرجّع البيع
update public.tenants set status = 'active' where slug = 'karak-a';
select tests.ok(app.tenant_active(ta), 'الاشتراك الفعّال يرجّع البيع') from w3;
select tests.login('00000000-0000-0000-0000-0000000000a2');
set role authenticated;
select tests.ok((select (public.place_order(ta, jsonb_build_object('id', gen_random_uuid(), 'truck_id', truck_a,
  'items', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1))))).total from w3) = 3.5, 'بعد التفعيل الطلب يتسجل بالسعر الجديد');
reset role;
update public.tenants set status = 'suspended' where slug = 'karak-a';
select tests.ok(not app.tenant_active(ta), 'الاشتراك الموقوف ما يبيع') from w3;
update public.tenants set status = 'trial', trial_ends_at = now() + interval '14 days' where slug = 'karak-a';

-- العميل ما يقدر يمدد تجربته أو يزوّد عرباته بنفسه
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$update public.tenants set trial_ends_at = now() + interval '1 year'$$, 'المالك ما يمدد التجربة بنفسه');
select tests.throws($$update public.tenants set extra_trucks = 10$$, 'المالك ما يزوّد عرباته بنفسه');
reset role;

-- ---------- حد العربات ----------
-- karak-a في التجربة وعنده عربتين ← يقدر يضيف الثالثة بس
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into public.trucks (tenant_id, name) select ta, 'العربة 3' from w3;
select tests.ok(tests.cnt('select * from public.trucks') = 3, 'التجربة: لحد 3 عربات');
select tests.throws($$insert into public.trucks (tenant_id, name) select ta, 'العربة 4' from w3$$, 'التجربة: العربة الرابعة مرفوضة');
update public.trucks set active = false where name = 'العربة 3' and tenant_id = (select ta from w3);
insert into public.trucks (tenant_id, name) select ta, 'العربة 4' from w3;
select tests.ok(tests.cnt('select * from public.trucks where active') = 3, 'إيقاف عربة يفتح مكان لعربة جديدة');
select tests.throws($$update public.trucks set active = true where name = 'العربة 3'$$, 'ما ينفع نرجّع عربة لو وصلنا للحد');
reset role;

-- الأدمن ما يضيف عربات (المالك بس)
select tests.login('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select tests.throws($$insert into public.trucks (tenant_id, name) select ta, 'أدمن' from w3$$, 'الأدمن ما يضيف عربات');
reset role;

-- الباقة الأساسية بعد التفعيل: عربة وحدة
select tests.login('00000000-0000-0000-0000-0000000000c1');
set role authenticated;
insert into public.trucks (tenant_id, name) select tc, 'العربة 2' from w3;
reset role;
update public.tenants set status = 'active', plan = 'basic' where slug = 'other-c';
select tests.login('00000000-0000-0000-0000-0000000000c1');
set role authenticated;
select tests.throws($$insert into public.trucks (tenant_id, name) select tc, 'العربة 3' from w3$$, 'الأساسية: ما ينفع عربة إضافية');
update public.trucks set active = false where name = 'العربة 2';
select tests.throws($$update public.trucks set active = false where name = 'العربة 1'$$, 'ما ينفع نوقف آخر عربة شغالة');
reset role;
update public.tenants set plan = 'fleet' where slug = 'other-c';
select tests.ok(app.truck_limit(tc) = 3, 'الأسطول: 3 عربات') from w3;
update public.tenants set extra_trucks = 2 where slug = 'other-c';
select tests.ok(app.truck_limit(tc) = 5, 'الأسطول + عربتين إضافيات = 5') from w3;

-- ---------- المنيو ----------
select tests.login('00000000-0000-0000-0000-00000000000b'); -- مالك B (قهوة)
set role authenticated;
insert into public.categories (tenant_id, name, sort) select tb, 'حلا', 9 from w3;
insert into public.products (tenant_id, category_id, name, price, cost)
select tb, (select id from public.categories where name = 'حلا' and tenant_id = (select tb from w3)), 'كوكيز', 6, 2 from w3;
select tests.ok(tests.cnt($$select id from public.products where name = 'كوكيز'$$) = 1, 'المالك يضيف تصنيف ومنتج');
delete from public.categories where name = 'حلا';
select tests.ok((select category_id from public.products where name = 'كوكيز') is null, 'حذف التصنيف يسيب المنتج من غير تصنيف');
update public.products set active = false where name = 'كوكيز';
select tests.ok(tests.cnt($$select id from public.products where name = 'كوكيز' and not active$$) = 1, 'المالك يوقف منتج');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- مندوب A
set role authenticated;
select tests.throws($$insert into public.products (tenant_id, name, price) select ta, 'x', 1 from w3$$, 'المندوب ما يضيف منتجات');
update public.products set price = 0 where tenant_id = (select ta from w3);
select tests.ok((select price from public.products where id = (select karak from w3)) = 3.5, 'المندوب ما يغيّر الأسعار');
reset role;

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

\o
\echo ALL WEEK 2B TESTS PASSED
