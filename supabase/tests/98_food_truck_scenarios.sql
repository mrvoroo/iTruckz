-- =====================================================================
-- المرحلة 3: سيناريوهات الفود ترك اللي ما كانتش متغطية (TEST_PLAN قسم 5). الباقي في 50 و60 و90 و96.
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) values ('98100000-0000-0000-0000-000000000001', 'sc-o@test'), ('98100000-0000-0000-0000-000000000002', 'sc-r@test');
select tests.login('98100000-0000-0000-0000-000000000001');
set role authenticated;
select public.create_tenant('عربة السيناريوهات', 'scenarios', 'coffee', 'المالك');
reset role;
create temp table sc as select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() p, gen_random_uuid() off,
  -- آخر نص ليل في الرياض. لو البيع هيبقى أقدم من 24 ساعة (دقيقتين كل يوم) نقرّبه، والوردية تفضل واحدة
  greatest(date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh', now() - interval '23 hours 50 minutes') mid
from public.tenants t where slug = 'scenarios';
insert into public.products (id, tenant_id, name, price, cost) select p, t, 'كرك', 3.33, 1 from sc union all select off, t, 'موسمي', 8, 2 from sc;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id) select t, '98100000-0000-0000-0000-000000000002', 'مندوب', 'runner', k from sc;
grant select on sc to authenticated;
create or replace function tests.sc_sell(p_at timestamptz, p_x jsonb default '{}') returns public.orders language sql as $$
  select public.place_order(t, jsonb_build_object('id', gen_random_uuid(), 'truck_id', k, 'offline', true, 'device_created_at', p_at, 'sent_at', now(),
    'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', 1))) || p_x) from sc $$;

-- ---------- وردية تعدّي نص الليل ----------
insert into public.shifts (tenant_id, truck_id, opened_by, opened_at, opening_cash) select t, k, '98100000-0000-0000-0000-000000000002', mid - interval '3 hours', 100 from sc;
select tests.login('98100000-0000-0000-0000-000000000002');
set role authenticated;
create temp table night as select o.* from sc, unnest(array[mid - interval '2 minutes', least(mid + interval '3 minutes', now())]) x(at), lateral tests.sc_sell(x.at, '{"parts": [{"method": "cash"}]}') o;
reset role;
select tests.ok((select count(distinct shift_id) from public.payments where order_id in (select id from night)) = 1, 'بيع 11:58 وبيع 12:03: نفس الوردية');
select tests.ok((select count(distinct p.business_day) = 1 from night p, sc where sc.mid = date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh')
  or (select mid <> date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh' from sc), 'ونفس يوم الشغل');

-- ---------- 50 طلب والنت مقطوع، اترفعوا بترتيب ملخبط ومكررين ----------
create temp table fifty as select gen_random_uuid() id, now() - make_interval(secs => g * 20) as at, g from generate_series(1, 50) g;
grant select on fifty to authenticated;
select tests.login('98100000-0000-0000-0000-000000000002');
set role authenticated;
select tests.sc_sell(at, jsonb_build_object('id', id, 'parts', '[{"method": "cash"}]'::jsonb)) from (select f.* from fifty f, generate_series(1, 2) order by md5(f.id::text || generate_series)) x;
reset role;
select tests.ok((select count(*) from public.orders o join fifty f on f.id = o.id) = 50 and (select count(*) from public.payments p join fifty f on f.id = p.order_id) = 50, '50 طلب اترفعوا مرتين: 50 طلب و50 دفعة بالظبط');
select tests.ok((select sum(p.amount) from public.payments p join fifty f on f.id = p.order_id) = 50 * 3.33, 'والفلوس مظبوطة بالهللة');

-- ---------- الهللات ----------
select tests.ok(app.zatca_tlv('x', '310122393500003', now(), 9.99, 1.30) is not null and (select amount from app.vat_of((select t from sc), 9.99)) = 0, 'من غير رقم ضريبي: ضريبة صفر');
update public.tenants set vat_number = '310122393500003' where id = (select t from sc);
select tests.login('98100000-0000-0000-0000-000000000002');
set role authenticated;
select tests.ok((select (total, vat_amount) = (9.99, 1.30) from tests.sc_sell(now(), jsonb_build_object('items', (select jsonb_build_array(jsonb_build_object('product_id', p, 'qty', 3)) from sc)))), '3 × 3.33 = 9.99 وضريبتها 1.30');
reset role;

-- ---------- منتج اتوقف والجهاز لسه بدون نت ----------
update public.products set active = false where id = (select off from sc);
select tests.login('98100000-0000-0000-0000-000000000002');
set role authenticated;
select tests.ok((select total = 8 from tests.sc_sell(now() - interval '5 minutes', jsonb_build_object('items', (select jsonb_build_array(jsonb_build_object('product_id', off)) from sc)))), 'المنتج الموقوف بيتقبل من جهاز كان بدون نت');
reset role;

-- ---------- الاشتراك خلص، وعلى الجهاز طلبات اتعملت قبل ما يخلص: القرار على وقت البيع ----------
update public.tenants set trial_ends_at = now() - interval '10 minutes' where id = (select t from sc);
select tests.login('98100000-0000-0000-0000-000000000002');
set role authenticated;
select tests.ok((select total > 0 and payment_status = 'paid' from tests.sc_sell(now() - interval '1 hour', '{"parts": [{"method": "cash"}]}')), 'طلب بدون نت قبل انتهاء الاشتراك بيتقبل بعده');
select tests.throws($$select tests.sc_sell(now() - interval '5 minutes')$$, 'طلب بدون نت بعد الانتهاء مرفوض');
select tests.throws($$select tests.sc_sell(now() - interval '25 hours')$$, 'وقت أقدم من 24 ساعة ما يفتحش باب بيع بعد الانتهاء');
select tests.throws($$select tests.sc_sell(now() - interval '1 hour', '{"offline": false}')$$, 'طلب والنت شغال ما ينفعش يتأرّخ لقبل الانتهاء');
select tests.throws($$select tests.sc_sell(now())$$, 'طلب جديد بعد الانتهاء مرفوض');
-- الكاش اللي في الدرج ما يتحبسش: الوردية تتقفل عادي
select tests.ok((public.close_shift((select id from public.shifts where truck_id = (select k from sc) and closed_at is null), 100 + 53 * 3.33) ->> 'difference')::numeric = 0, 'الوردية تتقفل بعد انتهاء الاشتراك ومظبوطة');
reset role;
select set_config('request.jwt.claims', '', false);
select tests.ok((select count(*) from public.audit_log where tenant_id = (select t from sc) and action = 'late_upload' and (data ->> 'after_expiry')::boolean) = 1, 'والمالك شايف إنه وصل بعد الانتهاء');
update public.tenants set trial_ends_at = now() + interval '1 day', status = 'suspended' where id = (select t from sc);
select tests.login('98100000-0000-0000-0000-000000000002');
set role authenticated;
select tests.throws($$select tests.sc_sell(now() - interval '1 hour')$$, 'العربة الموقوفة ما تبيعش بأي وقت');
reset role;
select set_config('request.jwt.claims', '', false);
select tests.throws($$update public.orders o set number = 1 where o.tenant_id = (select t from sc) and o.number = 2$$, 'رقمين زي بعض في نفس اليوم مرفوضين');
select tests.ok((select count(*) from tests.check_invariants((select t from sc))) = 0, 'الثوابت سليمة');
\o
\echo ALL FOOD TRUCK SCENARIOS PASSED
