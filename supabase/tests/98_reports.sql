-- =====================================================================
-- المرحلة 6: تقارير المالك. تلات أسابيع تشغيل لعربتين، وكل رقم متقارن بالدفتر مباشرة.
-- (إن كل تقسيم = الإجمالي: قاعدة I-17 في 11_invariants.sql، وبتشتغل على بيانات كل ملفات الاختبار)
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\ir reports_seed.sql

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000060' || g)::uuid, 'r' || g || '@test' from generate_series(0, 5) g;
create or replace function tests.r_as(n int) returns void language sql as $$ select tests.login(('00000000-0000-0000-0000-00000000060' || n)::uuid) $$;
grant execute on function tests.r_as(int) to authenticated;
select tests.r_as(0);
set role authenticated;
select public.create_tenant('عربة التقارير', 'rep-a', 'burger', 'المالك');
reset role;
select tests.r_as(5);
set role authenticated;
select public.create_tenant('عربة الجار', 'rep-b', 'coffee', 'الجار');
reset role;
drop table if exists g;
create temp table g as select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() k2, app.business_day(t.id, now()) d, (select id from public.tenants where slug = 'rep-b') t2,
  gen_random_uuid() cheap, gen_random_uuid() idle, gen_random_uuid() fresh from public.tenants t where slug = 'rep-a';
grant select on g to authenticated;
insert into public.trucks (id, tenant_id, name) select k2, t, 'العربة 2' from g;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-000000000601'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from g union all
select t, '00000000-0000-0000-0000-000000000602'::uuid, 'سالم', 'runner', k from g union all
select t, '00000000-0000-0000-0000-000000000603'::uuid, 'مطبخ', 'kitchen', k from g union all
select t, '00000000-0000-0000-0000-000000000604'::uuid, 'تركي', 'runner', k2 from g;
insert into public.bank_accounts (tenant_id, label, account) select t, 'الراجحي', 'SA0380000000608010167519' from g;
update public.tenants set vat_number = '310000000000003' where slug = 'rep-a';
select tests.seed_history(t, 21, 30) from g;
analyze;

-- ---------- 1) الدفتر مباشرة ----------
select tests.r_as(0);
create temp table rr as select public.profit_report(t, d - 21, d - 1) r, public.profit_report(t, d - 21, d - 1, k2) r2 from g;
create temp table led as
select sum(p.amount) filter (where true) revenue, -sum(p.amount) filter (where p.kind = 'refund') refunds,
  (select sum(o.vat_amount) from public.orders o where o.tenant_id = g.t and o.payment_status = 'paid') vat,
  (select sum(o.cost_total) from public.orders o where o.tenant_id = g.t and o.payment_status = 'paid' and o.status <> 'cancelled') cost,
  (select sum(o.cost_total) from public.orders o where o.tenant_id = g.t and (o.status = 'cancelled' or o.refunded_at is not null) and o.preparing_at is not null) waste,
  (select sum(o.discount_amount) from public.orders o where o.tenant_id = g.t and o.payment_status = 'paid') discounts,
  (select sum(e.amount) from public.expenses e where e.tenant_id = g.t) expenses
from public.payments p, g where p.tenant_id = g.t group by g.t;
select tests.ok((r ->> 'revenue')::numeric = l.revenue and (r ->> 'refunds')::numeric = l.refunds and l.refunds > 0, 'الإيراد والمرتجع = الدفتر') from rr, led l;
select tests.ok((r ->> 'vat')::numeric = l.vat and l.vat > 0, 'الضريبة = ضريبة الطلبات اللي فلوسها عندك') from rr, led l;
select tests.ok((r ->> 'cost')::numeric = l.cost and (r ->> 'waste')::numeric = l.waste and l.waste > 0, 'التكلفة والهدر، والطلب ما يتحسبش في الاتنين') from rr, led l;
select tests.ok((r ->> 'discounts')::numeric = l.discounts and l.discounts > 0 and (r ->> 'expenses')::numeric = l.expenses, 'الخصم والمصاريف') from rr, led l;
select tests.ok((r ->> 'net')::numeric = l.revenue - l.vat - l.cost - l.waste - l.expenses, 'الصافي') from rr, led l;
select tests.ok((r2 ->> 'general_expenses')::numeric > 0 and (r2 ->> 'expenses')::numeric = 21 * 30, 'تقرير عربة: مصاريفها بس، والعامة رقم لوحده') from rr;

-- فترات قصيرة وأسبوع في النص وكل عربة: كل تقسيم = الإجمالي
select tests.ok(count(x) = 0, 'كل تقسيم = الإجمالي: ' || p.a || ' → ' || p.b || coalesce(' ' || string_agg(x, ' | '), ''))
from g cross join lateral (values (d - 21, d - 1, null::uuid), (d - 9, d - 3, null), (d - 9, d - 3, k2), (d - 5, d - 5, null), (d - 5, d - 5, k), (d - 40, d - 20, null)) p(a, b, trk)
left join lateral tests.check_reports(t, p.a, p.b, p.trk) x on true group by p.a, p.b, p.trk;
-- مجموع العربتين = الكل
select tests.ok((public.profit_report(t, d - 21, d - 1, k) ->> 'revenue')::numeric + (rr.r2 ->> 'revenue')::numeric = (rr.r ->> 'revenue')::numeric, 'عربة + عربة = الكل') from g, rr;

-- ---------- 2) المقارنة ----------
select tests.ok(r -> 'previous' ->> 'from' = (d - 42)::text and r -> 'previous' ->> 'to' = (d - 22)::text and (r -> 'previous' ->> 'revenue')::numeric = 0 and not (r ->> 'partial')::boolean, 'المقارنة بفترة قبلها بنفس الطول') from rr, g;
create temp table p1 as select public.profit_report(t, d - 2, d - 2) a, public.profit_report(t, d - 9, d - 9) b, public.profit_report(t, d, d) now from g;
select tests.ok(a -> 'previous' ->> 'net' = b ->> 'net' and a -> 'previous' ->> 'orders' = b ->> 'orders' and (b ->> 'orders')::int > 0
  and (a -> 'change' ->> 'net')::numeric = (a ->> 'net')::numeric - (b ->> 'net')::numeric, 'يوم واحد: مقابل نفس اليوم الأسبوع اللي فات') from p1;
select tests.ok((now ->> 'partial')::boolean and (now -> 'previous' ->> 'revenue')::numeric = (
  select coalesce(sum(p.amount), 0) from public.payments p, g where p.tenant_id = g.t and p.at >= app.day_start(g.t, g.d - 7) and p.at < now() - interval '7 days'), 'النهارده لسه ما خلصش: لحد نفس الساعة بس') from p1;

-- ---------- 3) المنيو ----------
create temp table mm as select public.menu_report(t, d - 21, d - 1) m from g;
select tests.ok(count(distinct x ->> 'class') >= 3 and bool_and((x ->> 'class') in ('star', 'thin', 'hidden', 'dog', 'no_cost', 'new')), 'الأصناف متقسمة') from mm, jsonb_array_elements(m -> 'products') x;
select tests.ok(public.menu_report(t2, d - 21, d) -> 'products' -> 0 ->> 'class' = 'early', 'قبل 30 طلب: لسه بدري نحكم') from (select g.*, tests.r_as(5) from g) g;
select tests.r_as(0);
update public.products set cost = 0 where id = (select (m -> 'products' -> 0 ->> 'id')::uuid from mm);
insert into public.products (id, tenant_id, name, price, cost) select fresh, t, 'صنف جديد', 10, 3 from g union all select idle, t, 'صنف ما حدش طلبه', 10, 3 from g;
update public.products set created_at = now() - interval '40 days' where id = (select idle from g);
update public.order_items set unit_cost = 0 where product_id = (select (m -> 'products' -> 0 ->> 'id')::uuid from mm);
select tests.ok(m2.x ->> 'class' = 'no_cost', 'تكلفة صفر = «سجّل التكلفة»، مش ربح 100%')
from (select x from g, jsonb_array_elements(public.menu_report(t, d - 21, d - 1) -> 'products') x) m2, mm where m2.x ->> 'id' = m -> 'products' -> 0 ->> 'id';
select tests.ok(min(x ->> 'class') filter (where x ->> 'id' = fresh::text) = 'new' and min(x ->> 'class') filter (where x ->> 'id' = idle::text) = 'dog', 'جديد ما يتحكمش عليه، والقديم اللي ما يتطلبش يتشال')
from g, jsonb_array_elements(public.menu_report(t, d - 21, d - 1) -> 'products') x;
-- نرجّع التكلفة زي ما الطلبات اتحسبت بيها
update public.order_items i set unit_cost = (select h.cost from public.product_prices h where h.product_id = i.product_id order by h.valid_from limit 1) where product_id = (select (m -> 'products' -> 0 ->> 'id')::uuid from mm);

-- ---------- 4) الدرج والموظفين ----------
-- الباقي 200 لكل عربة، إلا لو آخر وردية قفلت على أقل منها (البيانات عشوائية، ويوم كاشه قليل بيطلع أحياناً)
create or replace function tests.drawer_left() returns numeric language sql security definer as $$
  select sum(least(200, x.counted_cash)) from (select distinct on (s.truck_id) s.counted_cash from public.shifts s, g where s.tenant_id = g.t order by s.truck_id, s.opened_at desc) x $$;
create temp table cf as select public.cash_flow_report(t, d - 21, d) f, public.staff_report(t, d - 21, d) s from g;
select tests.ok((f ->> 'differences')::numeric = -100 and (f ->> 'first_float')::numeric = 400 and (f ->> 'closing')::numeric = tests.drawer_left(), 'العجز (4 ورديات × 25)، وأول فكّة، والباقي في الدرج') from cf;
select tests.ok((f ->> 'closing')::numeric = (f ->> 'opening')::numeric + (f ->> 'sales')::numeric + (f ->> 'refunds')::numeric + (f ->> 'corrections')::numeric + (f ->> 'first_float')::numeric
  + (f ->> 'carried')::numeric + (f ->> 'opening_gaps')::numeric + (f ->> 'added')::numeric + (f ->> 'expenses')::numeric + (f ->> 'handovers')::numeric + (f ->> 'differences')::numeric, 'أول المدة + الحركة = آخر المدة') from cf;
select tests.ok((x ->> 'shortage')::numeric = -50 and (x ->> 'short_shifts')::int = 2 and x -> 'flags' ? 'shortage', 'العجز على صاحب الوردية، وعليه علامة') from cf, jsonb_array_elements(s -> 'staff') x where x ->> 'name' = 'سالم';
-- موظف مسحه من النظام يفضل باسم «غير محدد»
begin;
delete from public.memberships where user_id = '00000000-0000-0000-0000-000000000604';
select tests.ok((select (x ->> 'sales')::numeric > 0 from g, jsonb_array_elements(public.staff_report(t, d - 21, d) -> 'staff') x where x ->> 'name' = 'غير محدد')
  and (select count(*) = 0 from g, tests.check_reports(t, d - 21, d, null)), 'موظف اتمسح: مبيعاته باسم «غير محدد» وما بتختفيش');
rollback;

-- ---------- 5) المطبخ والعملاء والضريبة ونقطة التعادل ----------
select tests.ok((x ->> 'timed')::int + (x ->> 'untimed')::int = (r ->> 'orders')::int and (x ->> 'untimed')::int > 0 and (x ->> 'avg')::numeric between 2 and 14
  and (select sum((h ->> 'orders')::int) from jsonb_array_elements(x -> 'hours') h) = (x ->> 'timed')::int, 'وقت التجهيز، واللي ما اتقاسش معدود') from rr, (select public.kitchen_report(t, d - 21, d - 1) x from g) y;
select tests.ok((x ->> 'lost_count')::int = 0, 'مفيش حد بطّل ييجي') from (select public.customers_report(t, d - 21, d - 1) x from g) y;
begin;
set local session_replication_role = replica;
update public.orders set created_at = created_at - interval '45 days', business_day = business_day - 45 where tenant_id = (select t from g) and customer_id = (select id from public.customers where tenant_id = (select t from g) and plate = 'تقر1');
select tests.ok((x ->> 'lost_count')::int = 1 and x -> 'lost' -> 0 ->> 'plate' = 'تقر1' and (x -> 'lost' -> 0 ->> 'days')::int > 30, 'اللي بطّل ييجي من 30 يوم') from (select public.customers_report(t, d - 21, d - 1) x from g) y;
rollback;
-- الإقرار بتاريخ التقويم: من الطلبات مباشرة، من نص الليل لنص الليل
select tests.ok((v ->> 'vat')::numeric = l.vat and l.vat > 0 and (v ->> 'refunds_vat')::numeric > 0 and (v ->> 'registered')::boolean and (v ->> 'no_invoice')::int > 0, 'الإقرار: خاضع وضريبة ومرتجع، وطلبات من غير فاتورة')
from (select public.vat_report(t, d - 21, d - 1) v from g) y,
  (select coalesce(sum(o.vat_amount) filter (where (o.paid_at at time zone 'Asia/Riyadh')::date between d - 21 and d - 1), 0)
        - coalesce(sum(o.vat_amount) filter (where o.payment_status = 'refunded' and (coalesce(o.refunded_at, o.cancelled_at) at time zone 'Asia/Riyadh')::date between d - 21 and d - 1), 0) vat from public.orders o, g where o.tenant_id = g.t) l;
-- حد الربع: بيعة 1 الفجر أول يوم في الربع الجديد، ومرتجع 1:30 لبيعة من الربع القديم. يوم العربة واحد، والربع اتنين
begin;
set local session_replication_role = replica;
create temp table q on commit drop as
select t, z.q, (z.q - interval '3 months')::date prev, a.id a, a.vat_amount av, a.total at, b.id b, b.vat_amount bv, b.total bt
from g, lateral (select (date_trunc('quarter', d - 60) - interval '6 months')::date q) z,
  lateral (select o.* from public.orders o where o.tenant_id = g.t and o.payment_status = 'paid' and o.vat_amount > 0 and o.refunded_at is null and o.status <> 'cancelled' order by o.id limit 1) a,
  lateral (select o.* from public.orders o where o.tenant_id = g.t and o.payment_status = 'refunded' and o.vat_amount > 0 and o.vat_amount <> a.vat_amount order by o.id limit 1) b; -- رقمين مختلفين، وإلا الربعين يتشابهوا بالصدفة
update public.orders o set paid_at = (q.q + time '01:00') at time zone 'Asia/Riyadh' from q where o.id = q.a;
update public.payments p set shift_id = null, at = (q.q + time '01:00') at time zone 'Asia/Riyadh' from q where p.order_id = q.a;
update public.orders o set paid_at = (q.q - 1 + time '23:00') at time zone 'Asia/Riyadh', refunded_at = case when o.refunded_at is not null then (q.q + time '01:30') at time zone 'Asia/Riyadh' end,
  cancelled_at = case when o.cancelled_at is not null then (q.q + time '01:30') at time zone 'Asia/Riyadh' end from q where o.id = q.b;
update public.payments p set shift_id = null, at = case when p.kind = 'refund' then (q.q + time '01:30') at time zone 'Asia/Riyadh' else (q.q - 1 + time '23:00') at time zone 'Asia/Riyadh' end from q where p.order_id = q.b;
create temp table qv on commit drop as select public.vat_report(t, prev, q.q - 1) old, public.vat_report(t, q.q, q.q + 30) new, public.profit_report(t, prev, q.q - 1) profit from q;
select tests.ok((old ->> 'vat')::numeric = bv and (old ->> 'refunds_vat')::numeric = 0 and (old ->> 'taxable')::numeric = bt - bv, 'الربع القديم: بيعته بس، من غير بيعة 1 الفجر ولا المرتجع') from q, qv;
select tests.ok((new ->> 'sales_vat')::numeric = av and (new ->> 'refunds_vat')::numeric = bv and (new ->> 'vat')::numeric = av - bv and (new ->> 'taxable')::numeric = at - av
  and jsonb_array_length(new -> 'months') = 1 and (new -> 'months' -> 0 ->> 'month')::date = q.q, 'الربع الجديد: بيعة 1 الفجر والمرتجع، والشهر شهر الربع الجديد') from q, qv;
select tests.ok((profit ->> 'vat')::numeric = av and (profit ->> 'vat')::numeric <> (old ->> 'vat')::numeric, 'تقرير الأرباح بيوم العربة: الليلة كلها في آخر يوم، فبيفرق عن الإقرار') from q, qv;
select tests.ok((x ->> 'total')::numeric = av - bv and (x ->> 'count')::int = 2 and (y ->> 'total')::numeric = bv and (y ->> 'count')::int = 1
  and (select (public.report_orders(t, prev, q.q - 1, null, '{"metric": "vat"}') ->> 'total')::numeric = av from q), 'الطلبات ورا ضريبة الإقرار = رقمه في الربعين')
from (select public.report_orders(t, q.q, q.q + 30, null, '{"metric": "vat", "calendar": "1"}') x, public.report_orders(t, prev, q.q - 1, null, '{"metric": "vat", "calendar": "1"}') y from q) z, q;
select tests.ok(count(*) = 0, 'I-17 على الربعين' || coalesce(': ' || string_agg(c, ' | '), '')) from q, lateral (select * from tests.check_reports(t, prev, q.q - 1, null) union all select * from tests.check_reports(t, q.q, q.q + 30, null)) c(c);
rollback;
select tests.ok(b ->> 'status' = 'ok' and (b ->> 'work_days')::int = 21 and abs((b ->> 'fixed')::numeric - (select sum(amount) from public.expenses e, g where e.tenant_id = g.t and e.category in ('location', 'salaries'))) < 0.01
  and (b ->> 'sales_needed')::numeric * (b ->> 'margin_pct')::numeric / 100 between (b ->> 'fixed_per_day')::numeric * 0.99 and (b ->> 'fixed_per_day')::numeric * 1.01 + 1, 'نقطة التعادل: مبيعات اليوم × الهامش = الثابت في اليوم')
from (select public.heatmap_report(t, d - 21, d - 1) -> 'break_even' b from g) y;
select tests.r_as(5);
select tests.ok(public.heatmap_report(t2, d - 5, d) -> 'break_even' ->> 'status' = 'early', 'عربة جديدة: من غير رقم مخترع') from g;

-- ---------- 6) أول شاشة والملخص ----------
select tests.r_as(0);
select tests.ok((b ->> 'cash')::numeric = tests.drawer_left() and (b ->> 'open_shifts')::int = 0 and (b -> 'insight' ->> 'pct')::numeric between 5 and 100 and (b -> 'tomorrow' ->> 'avg')::numeric > 0, 'أول شاشة: الكاش والجملة وبكرة') from (select public.owner_brief(t) b from g) y;
select tests.ok((select b -> 'insight' from (select public.owner_brief(t2) b from (select g.*, tests.r_as(5) from g) g) y) = 'null'::jsonb, 'من غير بيانات: من غير جملة مخترعة');
select tests.r_as(0);
-- وردية حقيقية النهارده: الملخص يستنى التقفيل
set role authenticated;
select public.open_shift(t, k, 200) from g;
select public.place_order(t, jsonb_build_object('id', '06000000-0000-0000-0000-000000000001', 'truck_id', k, 'paid', true, 'payment_method', 'cash', 'items', jsonb_build_array(jsonb_build_object('product_id', fresh, 'qty', 3)))) from g;
select tests.ok(public.daily_summary(t) is null, 'وردية مفتوحة: من غير ملخص') from g;
select tests.ok((public.owner_brief(t, k) ->> 'cash')::numeric = 230, 'الكاش اللي المفروض معاك = الدرج دلوقتي') from g;
select public.close_shift((select id from public.shifts where closed_at is null and tenant_id = t), 220) from g;
select tests.ok((x ->> 'revenue')::numeric = 30 and (x ->> 'difference')::numeric = -10 and (x ->> 'drawer')::numeric = tests.drawer_left() + 20 and x -> 'top' ->> 'name' = 'صنف جديد', 'الملخص بعد آخر تقفيل') from (select public.daily_summary(t) x from g) y;
-- الفرق في التقرير = الفرق في شاشة الوردية
select tests.ok(count(*) > 0 and bool_and((x ->> 'difference')::numeric = coalesce((public.shift_summary((x ->> 'id')::uuid) ->> 'corrected_difference')::numeric, (x ->> 'difference')::numeric)), 'فرق الوردية في التقرير = شاشتها')
from g, jsonb_array_elements(public.cash_flow_report(t, d, d) -> 'shifts') x;
reset role;

-- ---------- 7) الطلبات ورا الرقم ----------
select tests.ok(jsonb_array_length(x -> 'rows') = 10 and (x ->> 'count')::int > 400 and x -> 'rows' -> 0 ->> 'items' like '%×%' and x -> 'rows' -> 0 ? 'amount', 'صفحة من الطلبات بأصنافها') from (select public.report_orders(t, d - 21, d - 1, null, '{}', 10, 20) x from g) y;
select tests.ok((select count(distinct r ->> 'id') = (max(z.x ->> 'count'))::int from g, generate_series(0, 750, 250) o, lateral (select public.report_orders(t, d - 21, d - 1, null, '{}', 250, o) x) z, jsonb_array_elements(z.x -> 'rows') r), 'الصفحات ورا بعض: كل طلب مرة واحدة');
select tests.throws($$select public.report_orders((select t from g), current_date, current_date, null, '{"metric": "profit; drop table"}')$$, 'رقم مش معروف مرفوض');

-- ---------- 8) الصلاحيات: كل دالة بكل دور ----------
create temp table fns as select unnest(array['profit_report(%s, %s, %s)', 'cash_flow_report(%s, %s, %s)', 'staff_report(%s, %s, %s)', 'menu_report(%s, %s, %s)', 'heatmap_report(%s, %s, %s)', 'trucks_report(%s, %s, %s)',
  'customers_report(%s, %s, %s)', 'kitchen_report(%s, %s, %s)', 'vat_report(%s, %s, %s)', 'report_orders(%s, %s, %s)', 'owner_brief(%s)', 'daily_summary(%s)']) f;
grant select on fns to authenticated;
select tests.r_as(1);
set role authenticated;
do $$ declare f record; begin for f in select format('select public.' || fns.f, '(select t from g)', 'current_date - 5', 'current_date') q from fns loop execute f.q; end loop; end $$;
reset role;
select tests.ok(true, 'الأدمن يفتح كل التقارير');
do $$ declare f record; u int; m text; begin
  foreach u in array array[2, 3, 5] loop -- مندوب، مطبخ، مالك عميل تاني
    perform tests.r_as(u);
    set local role authenticated;
    for f in select fns.f, format('select public.' || fns.f, '(select t from g)', 'current_date - 5', 'current_date') q from fns loop
      begin execute f.q; m := 'عدّى'; exception when insufficient_privilege then m := sqlerrm; end;
      if m <> 'forbidden' then raise exception 'FAIL: المستخدم % مع %: %', u, f.f, m; end if;
    end loop;
    reset role;
  end loop;
end $$;
select tests.ok(true, 'المندوب والمطبخ ومالك تاني: كل التقارير مقفولة');
select tests.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('report_events', 'report_items', 'report_totals', 'report_side', 'report_net', 'report_guard', 'drawers', 'closed_shifts', 'break_even', 'kitchen_times')
  and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))), 'الدوال الداخلية مقفولة على النداء المباشر');
select tests.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (select split_part(f, '(', 1) from fns) and has_function_privilege('anon', p.oid, 'execute')), 'الزائر ما ينادّيش أي تقرير');
-- عربة عميل تاني في الفلتر: صفر، مش أرقامه
select tests.r_as(0);
select tests.r_as(5);
select tests.ok((public.profit_report(t2, d - 21, d, k) ->> 'revenue')::numeric = 0 and (public.cash_flow_report(t2, d - 21, d, k) ->> 'closing')::numeric = 0
  and (public.report_orders(t2, d - 21, d, k) ->> 'count')::int = 0, 'عربة عميل تاني في الفلتر: صفر') from g;
select tests.ok((public.report_orders(t2, d - 21, d, null, jsonb_build_object('staff', '00000000-0000-0000-0000-000000000602')) ->> 'count')::int = 0, 'وموظف عميل تاني: صفر') from g;
-- ---------- 9) أسبوع عادي بالدوال الحقيقية: ما فيه حركة ما لها تفسير ----------
-- كل يوم: فكّة، مبيعات، مرتجع، مصروف، تسليم قبل وبعد التقفيل، وفرق في العد. والكاش اللي اتباع بدون نت بيوصل بعد التقفيل أو بعد فتح اللي بعدها (ومرة اتباع بعد التقفيل أصلاً)، والفكّة الجديدة غير اللي اتساب.
-- commit بعد كل خطوة عشان الوقت يتحرك زي الحقيقة، وبعدين اليوم كله يترجع لورا
create temp table wk as select t2 t, gen_random_uuid() k, d, (select id from public.products p where p.tenant_id = t2 limit 1) p, null::uuid s, null::jsonb late from (select t2, app.business_day(t2, now()) d from g) x;
insert into public.trucks (id, tenant_id, name) select k, t, 'عربة الأسبوع' from wk;
insert into public.products (tenant_id, name, price) select t, 'صنف الأسبوع', 10 from wk where p is null;
update wk set p = (select id from public.products x where x.tenant_id = t limit 1) where p is null;
select tests.r_as(5);
do $$
declare w wk; i int; v_id uuid; v_shift uuid; v_prev uuid; v_ord jsonb; v_late jsonb; v_at timestamptz; v_day date;
begin
  select * into w from wk;
  for i in reverse 7..1 loop
    select id into v_shift from public.open_shift(w.t, w.k, 100 + i * 7); commit;
    if v_late is not null then -- كاش إمبارح وصل بعد ما وردية النهارده اتفتحت
      perform public.place_order(w.t, v_late || jsonb_build_object('sent_at', now())); v_late := null; commit;
    end if;
    v_id := gen_random_uuid();
    v_ord := jsonb_build_object('truck_id', w.k, 'paid', true, 'payment_method', 'cash', 'items', jsonb_build_array(jsonb_build_object('product_id', w.p, 'qty', 5)));
    perform public.place_order(w.t, v_ord || jsonb_build_object('id', gen_random_uuid())); commit;
    perform public.place_order(w.t, v_ord || jsonb_build_object('id', v_id)); commit;
    perform public.cancel_order(v_id, 'غلط', true); commit;
    perform public.add_cash_movement(v_shift, 'expense', 12, 'supplies', 'ثلج'); commit;
    perform public.add_cash_movement(v_shift, 'in', 20, null, 'فكّة زيادة'); commit;
    perform public.add_cash_movement(v_shift, 'handover', 30, null, null); commit;
    v_at := clock_timestamp(); commit;
    v_late := v_ord || jsonb_build_object('id', gen_random_uuid(), 'device_created_at', v_at);
    perform public.close_shift(v_shift, 90 + i); commit;
    if i % 2 = 0 then perform public.place_order(w.t, v_late || jsonb_build_object('sent_at', now())); v_late := null; commit; end if; -- وصل بعد التقفيل
    perform public.add_cash_movement(v_shift, 'handover', 40, null, null); commit;
    -- كله يوم لورا
    perform set_config('session_replication_role', 'replica', false);
    update public.shifts set opened_at = opened_at - interval '1 day', closed_at = closed_at - interval '1 day' where truck_id = w.k;
    update public.cash_movements set at = at - interval '1 day' where truck_id = w.k;
    update public.payments set at = at - interval '1 day' where truck_id = w.k;
    update public.orders set created_at = created_at - interval '1 day', paid_at = paid_at - interval '1 day', cancelled_at = cancelled_at - interval '1 day', refunded_at = refunded_at - interval '1 day' where truck_id = w.k;
    for v_day in select distinct business_day from public.orders where truck_id = w.k order by 1 loop update public.orders set business_day = v_day - 1 where truck_id = w.k and business_day = v_day; end loop;
    update public.expenses set spent_on = spent_on - 1 where truck_id = w.k;
    delete from public.order_counters where truck_id = w.k;
    insert into public.order_counters (tenant_id, truck_id, business_day, last_number) select tenant_id, truck_id, business_day, max(number) from public.orders where truck_id = w.k group by 1, 2, 3;
    perform set_config('session_replication_role', 'origin', false);
    if v_late is not null then v_late := v_late || jsonb_build_object('device_created_at', v_at - interval '1 day' + case when i = 5 then interval '1 minute' else interval '0' end); end if;
    commit;
  end loop;
end $$;
select tests.ok((f ->> 'unexplained')::numeric = 0 and (f ->> 'first_float')::numeric > 0 and (f ->> 'opening_gaps')::numeric <> 0 and (f ->> 'refunds')::numeric < 0 and (f ->> 'added')::numeric = 140
  and (f ->> 'expenses')::numeric = -84 and (f ->> 'handovers')::numeric = -490 and (f ->> 'differences')::numeric <> 0, 'أسبوع عادي: كل ريال له سطر، وما فيه حركة ما لها تفسير') from (select public.cash_flow_report(t, d - 7, d, k) f from wk) x;
select tests.ok(count(*) = 8 and bool_and((public.cash_flow_report(t, d - n, d - n, k) ->> 'unexplained')::numeric = 0), 'وكل يوم لوحده كمان') from wk, generate_series(0, 7) n;
select tests.ok(min(c) = -25 and max(c) = 25 and sum(c) = 0 and count(*) filter (where c <> 0) = 2, 'كاش اتباع والوردية مقفولة: يطلع من يومه ويدخل درج اليوم اللي بعده') from (select (public.cash_flow_report(t, d - n, d - n, k) ->> 'carried')::numeric c from wk, generate_series(0, 7) n) x;

select set_config('request.jwt.claims', '{}', false);
select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة بعد تلات أسابيع شغل' || coalesce(': ' || (select left(string_agg(rule || ' ' || detail, ' | '), 500) from tests.check_invariants()), ''));
\o
\echo ALL REPORTS TESTS PASSED
