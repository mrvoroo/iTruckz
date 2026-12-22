-- قياس سرعة التقارير على سنة: 100 ألف طلب لعربتين. الهدف: أي تقرير في أقل من ثانيتين.
-- التشغيل على Postgres فاضي بعد shim والـ migrations و10_rls_isolation.sql:  psql "$DATABASE_URL" -f supabase/probes/reports_speed.sql
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
\ir ../tests/reports_seed.sql
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000611', 'speed@test'), ('00000000-0000-0000-0000-000000000612', 'speed2@test'), ('00000000-0000-0000-0000-000000000613', 'speed3@test');
select tests.login('00000000-0000-0000-0000-000000000611') \gset x_
select public.create_tenant('عربة السرعة', 'speed', 'burger', 'المالك') as t \gset
insert into public.trucks (tenant_id, name) values (:'t', 'العربة 2');
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select :'t', ('00000000-0000-0000-0000-00000000061' || n + 1)::uuid, 'مندوب ' || n, 'runner', id from (select id, row_number() over (order by created_at, id) n from public.trucks where tenant_id = :'t') k;
update public.tenants set vat_number = '310000000000003' where id = :'t';
insert into public.bank_accounts (tenant_id, label, account) values (:'t', 'الراجحي', 'SA0380000000608010167519');
select tests.seed_history(:'t', 364, 276);
analyze;
select app.business_day(:'t', now()) - 364 as a, app.business_day(:'t', now()) as b \gset
create temp table ms (name text, ms numeric);
create or replace function pg_temp.clock(p_name text, q text) returns void language plpgsql as $$
declare v timestamptz := clock_timestamp(); begin execute q; insert into ms values (p_name, round(extract(epoch from clock_timestamp() - v) * 1000)); end $$;
set work_mem = '4MB'; -- أصغر من Supabase الحقيقي
set role authenticated;
reset role;
select pg_temp.clock(f, format('select public.%s(%L, %L, %L)', f, :'t', :'a', :'b')) from unnest(array['profit_report', 'cash_flow_report', 'staff_report', 'menu_report', 'heatmap_report', 'trucks_report', 'customers_report', 'kitchen_report', 'vat_report', 'report_orders']) f \g /dev/null
select pg_temp.clock('orders: product', format('select public.report_orders(%L, %L, %L, null, %L)', :'t', :'a', :'b', jsonb_build_object('metric', 'product', 'product', (select id from public.products where tenant_id = :'t' limit 1)))) \g /dev/null
select pg_temp.clock('orders: returning', format('select public.report_orders(%L, %L, %L, null, %L)', :'t', :'a', :'b', '{"seg": "returning"}')) \g /dev/null
select pg_temp.clock('orders: export 5000', format('select public.report_orders(%L, %L, %L, null, %L, 5000)', :'t', :'a', :'b', '{}')) \g /dev/null
select pg_temp.clock('owner_brief', format('select public.owner_brief(%L)', :'t')) \g /dev/null
select pg_temp.clock('daily_summary', format('select public.daily_summary(%L)', :'t')) \g /dev/null
select pg_temp.clock('profit_report يوم', format('select public.profit_report(%L, %L, %L)', :'t', :'b', :'b')) \g /dev/null
select count(*) || ' طلب' from public.orders where tenant_id = :'t';
select rpad(name, 24) || ms || ' ms' || case when ms > 2000 then '   ← بطيء' else '' end from ms order by ms desc;
