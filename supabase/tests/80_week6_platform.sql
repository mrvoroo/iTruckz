-- =====================================================================
-- اختبارات الأسبوع 6: السوبر أدمن، تفعيل الاشتراك، الإيقاف التلقائي
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ff', 'platform@test');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ff');
-- دخول بخطوتين (aal2) زي ما Supabase بيحطها في الجلسة بعد كود تطبيق المصادقة
create or replace function tests.login_mfa(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, false)
$$;

create temp table w8 as
select (select id from public.tenants where slug = 'coffee-b') tb,
       (select t.id from public.trucks t join public.tenants x on x.id = t.tenant_id where x.slug = 'coffee-b' limit 1) truck_b,
       (select p.id from public.products p join public.tenants x on x.id = p.tenant_id where x.slug = 'coffee-b' limit 1) prod_b;
grant select on w8 to authenticated;

-- ---------- مش سوبر أدمن ----------
select tests.login('00000000-0000-0000-0000-00000000000b'); -- مالك B
set role authenticated;
select tests.ok(public.platform_admin_status() = 'none', 'المالك مش سوبر أدمن');
select tests.throws($$select public.platform_tenants()$$, 'المالك ما يشوفش لوحة المنصة');
select tests.throws($$select public.platform_stats(30)$$, 'المالك ما يشوفش إحصائيات المنصة');
select tests.throws($$select public.activate_subscription((select tb from w8), 'basic', 1, 99, 'transfer')$$, 'المالك ما يفعّلش اشتراك لنفسه');
select tests.throws($$update public.tenants set status = 'active' where id = (select tb from w8)$$, 'المالك ما يغيّرش حالة الاشتراك');
reset role;

-- ---------- التجربة خلصت: البيع يقف ----------
update public.tenants set trial_ends_at = now() - interval '1 day' where slug = 'coffee-b';
select tests.ok(not app.tenant_active((select tb from w8)), 'التجربة خلصت = البيع واقف');

create temp table exp_sales as select coalesce(sum(total), 0) v from public.orders o join public.tenants t on t.id = o.tenant_id
  where t.slug = 'karak-a' and o.payment_status = 'paid' and o.created_at >= now() - interval '30 days';
create temp table exp_trucks as select count(*) n from public.trucks k join public.tenants t on t.id = k.tenant_id where t.slug = 'karak-a';
grant select on exp_sales, exp_trucks to authenticated;

-- ---------- المطوّر من غير الخطوة التانية ----------
select tests.login('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select tests.ok(public.platform_admin_status() = 'needs_mfa', 'المطوّر من غير كود التطبيق: محتاج الخطوة التانية');
select tests.throws($$select public.platform_tenants()$$, 'من غير الخطوة التانية: مفيش بيانات');
select tests.throws($$select public.activate_subscription((select tb from w8), 'basic', 1, 99, 'transfer')$$, 'من غير الخطوة التانية: ما يفعّلش');
reset role;

-- ---------- السوبر أدمن ----------
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select tests.ok(public.platform_admin_status() = 'ok', 'السوبر أدمن معروف بعد الخطوتين');
select tests.ok(exists (select 1 from jsonb_array_elements(public.platform_tenants()) x where x ->> 'slug' = 'coffee-b' and x -> 'owner' ->> 'email' = 'owner-b@test'),
  'لوحة المنصة فيها العميل وإيميل المالك');
select tests.ok((select (x ->> 'sales')::numeric from jsonb_array_elements(public.platform_tenants()) x where x ->> 'slug' = 'karak-a')
  = (select v from exp_sales), 'مبيعات الترك في اللوحة = المدفوع آخر 30 يوم');
select tests.ok((public.platform_stats(30) ->> 'tenants')::int = (select count(*) from public.tenants), 'عدد التركات في الإحصائيات');
select tests.ok(jsonb_array_length(public.platform_stats(30) -> 'series') = 30, 'سلسلة 30 يوم');
select tests.ok((public.platform_stats(30) ->> 'gmv')::numeric >= 0 and (public.platform_stats(30) -> 'income_months') is not null, 'المبيعات والدخل الشهري');
select tests.ok((public.platform_tenant((select id from public.tenants where slug = 'karak-a')) -> 'totals' ->> 'orders')::int > 0, 'شاشة الترك فيها طلباته');
select tests.ok(jsonb_array_length(public.platform_tenant((select id from public.tenants where slug = 'karak-a')) -> 'trucks') = (select n from exp_trucks), 'شاشة الترك فيها كل عرباته');
select tests.ok(public.platform_tenant((select id from public.tenants where slug = 'karak-a')) -> 'tenant' -> 'vat_number' is null, 'الرقم الضريبي مش راجع في الشاشة');
select tests.throws($$select public.activate_subscription((select tb from w8), 'basic', 2, 99, 'transfer')$$, 'مدة غلط مرفوضة');
select tests.throws($$select public.activate_subscription((select tb from w8), 'basic', 1, 99, 'bitcoin')$$, 'طريقة دفع غلط مرفوضة');
select public.activate_subscription(tb, 'pro', 1, 199, 'stc_pay', 'STC-123') from w8;
reset role;

select tests.ok((select status from public.tenants where slug = 'coffee-b') = 'active', 'الاشتراك اتفعّل');
select tests.ok((select plan from public.tenants where slug = 'coffee-b') = 'pro', 'الباقة اتغيّرت');
select tests.ok((select (paid_until at time zone 'Asia/Riyadh')::date from public.tenants where slug = 'coffee-b')
  = ((now() at time zone 'Asia/Riyadh')::date + interval '1 month')::date, 'مدفوع لحد شهر من النهارده');
select tests.ok(app.tenant_active((select tb from w8)), 'بعد التفعيل البيع رجع');
select tests.ok(exists (select 1 from public.audit_log where entity = 'subscription' and action = 'activate'), 'التفعيل في سجل العمليات');

-- تجديد بدري: يبدأ من آخر يوم مدفوع (ما يضيعش أيام)
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select public.activate_subscription(tb, 'pro', 3, 597, 'transfer') from w8;
reset role;
select tests.ok((select (paid_until at time zone 'Asia/Riyadh')::date from public.tenants where slug = 'coffee-b')
  = ((now() at time zone 'Asia/Riyadh')::date + interval '1 month' + interval '3 months')::date, 'التجديد بدري يكمّل بعد آخر يوم مدفوع');

-- المالك يشوف اشتراكاته
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.ok((select count(*) from public.subscriptions) = 2, 'المالك يشوف اشتراكاته');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.ok((select count(*) from public.subscriptions) = 0, 'مالك A ما يشوفش اشتراكات B');
reset role;

-- ---------- الإيقاف التلقائي ----------
update public.tenants set paid_until = now() - interval '1 day' where slug = 'coffee-b';
select tests.ok(app.tenant_active((select tb from w8)), 'يوم بعد الانتهاء: لسه في السماح');
update public.tenants set paid_until = now() - interval '3 days' where slug = 'coffee-b';
select tests.ok(not app.tenant_active((select tb from w8)), 'بعد السماح: البيع يقف لوحده');
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select tests.ok((select (x ->> 'active')::boolean from jsonb_array_elements(public.platform_tenants()) x where x ->> 'slug' = 'coffee-b') is false,
  'اللوحة بتبيّن إنه واقف');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.throws($$select public.place_order((select tb from w8), jsonb_build_object('id', gen_random_uuid(), 'truck_id', (select truck_b from w8),
  'items', jsonb_build_array(jsonb_build_object('product_id', (select prod_b from w8), 'qty', 1))))$$, 'الطلب مرفوض بعد انتهاء الاشتراك');
reset role;

-- ---------- إيقاف ورجوع ----------
update public.tenants set paid_until = now() + interval '10 days' where slug = 'coffee-b';
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select public.set_tenant_status(tb, true) from w8;
reset role;
select tests.ok(not app.tenant_active((select tb from w8)), 'الموقوف ما يبيعش حتى لو مدفوع');
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select public.set_tenant_status(tb, false) from w8;
reset role;
select tests.ok((select status from public.tenants where slug = 'coffee-b') = 'active' and app.tenant_active((select tb from w8)), 'الرجوع يرجّعه مشترك');

-- ---------- مدّ التجربة ----------
update public.tenants set status = 'trial', paid_until = null, trial_ends_at = now() - interval '1 day' where slug = 'coffee-b';
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select public.extend_trial(tb, 7) from w8;
reset role;
select tests.ok(app.tenant_active((select tb from w8)), 'مدّ التجربة رجّع البيع');
select tests.ok((select trial_ends_at from public.tenants where slug = 'coffee-b') > now() + interval '6 days', 'التجربة اتمدّت 7 أيام من النهارده');

-- ---------- المدينة في التسجيل ----------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'new-owner@test');
select tests.login('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
select public.create_tenant('ترك جدة', 'jeddah-truck', 'coffee', 'سعد', 'جدة');
reset role;
select tests.ok((select city from public.tenants where slug = 'jeddah-truck') = 'جدة', 'المدينة اتحفظت مع التسجيل');
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select tests.ok(exists (select 1 from jsonb_array_elements(public.platform_stats(30) -> 'city_mix') x where x ->> 'city' = 'جدة'), 'توزيع المدن فيه جدة');
reset role;

-- نرجّع العميل زي ما كان
update public.tenants set status = 'trial', plan = 'basic', paid_until = null, trial_ends_at = now() + interval '14 days' where slug = 'coffee-b';

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

\o
\echo ALL WEEK 6 PLATFORM TESTS PASSED
