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
create temp table cf as select public.cash_flow_report(t, d - 21, d) f, public.staff_report(t, d - 21, d) s from g;
select tests.ok((f ->> 'differences')::numeric = -100 and (f ->> 'first_float')::numeric = 400 and (f ->> 'closing')::numeric = 400, 'العجز (4 ورديات × 25)، وأول فكّة، والباقي في الدرج') from cf;
select tests.ok((f ->> 'closing')::numeric = (f ->> 'opening')::numeric + (f ->> 'sales')::numeric + (f ->> 'refunds')::numeric + (f ->> 'corrections')::numeric + (f ->> 'first_float')::numeric
  + (f ->> 'opening_gaps')::numeric + (f ->> 'added')::numeric + (f ->> 'expenses')::numeric + (f ->> 'handovers')::numeric + (f ->> 'differences')::numeric, 'أول المدة + الحركة = آخر المدة') from cf;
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
select tests.ok((v ->> 'vat')::numeric = (r ->> 'vat')::numeric and (v ->> 'refunds_vat')::numeric > 0 and (v ->> 'registered')::boolean and (v ->> 'no_invoice')::int > 0, 'الإقرار: خاضع وضريبة ومرتجع، وطلبات من غير فاتورة') from rr, (select public.vat_report(t, d - 21, d - 1) v from g) y;
select tests.ok(b ->> 'status' = 'ok' and (b ->> 'work_days')::int = 21 and abs((b ->> 'fixed')::numeric - (select sum(amount) from public.expenses e, g where e.tenant_id = g.t and e.category in ('location', 'salaries'))) < 0.01
  and (b ->> 'sales_needed')::numeric * (b ->> 'margin_pct')::numeric / 100 between (b ->> 'fixed_per_day')::numeric * 0.99 and (b ->> 'fixed_per_day')::numeric * 1.01 + 1, 'نقطة التعادل: مبيعات اليوم × الهامش = الثابت في اليوم')
from (select public.heatmap_report(t, d - 21, d - 1) -> 'break_even' b from g) y;
select tests.r_as(5);
select tests.ok(public.heatmap_report(t2, d - 5, d) -> 'break_even' ->> 'status' = 'early', 'عربة جديدة: من غير رقم مخترع') from g;

-- ---------- 6) أول شاشة والملخص ----------
select tests.r_as(0);
select tests.ok((b ->> 'cash')::numeric = 400 and (b ->> 'open_shifts')::int = 0 and (b -> 'insight' ->> 'pct')::numeric between 5 and 100 and (b -> 'tomorrow' ->> 'avg')::numeric > 0, 'أول شاشة: الكاش والجملة وبكرة') from (select public.owner_brief(t) b from g) y;
select tests.ok((select b -> 'insight' from (select public.owner_brief(t2) b from (select g.*, tests.r_as(5) from g) g) y) = 'null'::jsonb, 'من غير بيانات: من غير جملة مخترعة');
select tests.r_as(0);
-- وردية حقيقية النهارده: الملخص يستنى التقفيل
set role authenticated;
select public.open_shift(t, k, 200) from g;
select public.place_order(t, jsonb_build_object('id', '06000000-0000-0000-0000-000000000001', 'truck_id', k, 'paid', true, 'payment_method', 'cash', 'items', jsonb_build_array(jsonb_build_object('product_id', fresh, 'qty', 3)))) from g;
select tests.ok(public.daily_summary(t) is null, 'وردية مفتوحة: من غير ملخص') from g;
select tests.ok((public.owner_brief(t, k) ->> 'cash')::numeric = 230, 'الكاش اللي المفروض معاك = الدرج دلوقتي') from g;
select public.close_shift((select id from public.shifts where closed_at is null and tenant_id = t), 220) from g;
select tests.ok((x ->> 'revenue')::numeric = 30 and (x ->> 'difference')::numeric = -10 and (x ->> 'drawer')::numeric = 420 and x -> 'top' ->> 'name' = 'صنف جديد', 'الملخص بعد آخر تقفيل') from (select public.daily_summary(t) x from g) y;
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
select set_config('request.jwt.claims', '{}', false);
select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة بعد تلات أسابيع شغل' || coalesce(': ' || (select left(string_agg(rule || ' ' || detail, ' | '), 500) from tests.check_invariants()), ''));
\o
\echo ALL REPORTS TESTS PASSED
