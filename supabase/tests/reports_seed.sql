-- بيانات تشغيل كاملة لعميل: ورديات وطلبات ودفع وخصم وإلغاء ومرتجع ومصاريف، لحد إمبارح.
-- بيستخدمها 98_reports.sql (أسابيع) وprobes/reports_speed.sql (سنة). مش اختبار لوحده.
-- نفس العشوائية كل مرة (setseed)، ومن غير triggers عشان التواريخ تبقى قديمة.
create or replace function tests.seed_history(p_tenant uuid, p_days int, p_per_day int) returns void language plpgsql as $$
declare v_today date := app.business_day(p_tenant, now());
begin
  perform setseed(0.42);
  set local session_replication_role = replica;

  create temp table hs on commit drop as -- وردية لكل عربة كل يوم: 4 العصر لحد 2 بالليل
  select gen_random_uuid() id, gen_random_uuid() exp, k.id truck, d as day, (d + time '16:00') at time zone 'Asia/Riyadh' a, (d + 1 + time '02:00') at time zone 'Asia/Riyadh' b,
    (array(select m.user_id from public.memberships m where m.tenant_id = p_tenant and m.role = 'runner' and m.truck_id = k.id order by m.display_name))[1] runner, row_number() over (partition by k.id order by d) n
  from (select (v_today - g)::date d from generate_series(1, p_days) g) x, public.trucks k where k.tenant_id = p_tenant;
  create temp table hp on commit drop as select p.*, row_number() over (order by p.name) n, count(*) over () total from public.products p where p.tenant_id = p_tenant;
  create temp table hc on commit drop as select gen_random_uuid() id, g n from generate_series(1, greatest(20, p_days * p_per_day / 12)) g;
  insert into public.customers (id, tenant_id, plate, car_type) select id, p_tenant, 'تقر' || n, 'كامري' from hc;

  create temp table ho on commit drop as
  select gen_random_uuid() id, s.id shift, s.truck, s.day, s.runner, s.a + (s.b - s.a) * (0.02 + 0.93 * sqrt(random())) as at, row_number() over (partition by s.id) n, random() r, random() pay, random() dr, random() cr, random() prep, random() rush
  from hs s, generate_series(1, p_per_day / (select count(*) from public.trucks where tenant_id = p_tenant)::int) g;
  create temp table hi on commit drop as
  select o.id, p.id product, p.name, p.price, p.cost, 1 + (random() * 1.6)::int qty from ho o cross join lateral (select o.id, g, random() q from generate_series(1, 1 + (o.rush * 2)::int) g) z
  join hp p on p.n = 1 + floor(z.q * z.q * p.total)::int; -- أصناف مطلوبة أكتر من أصناف
  create temp table hx on commit drop as
  select o.*, i.sub, i.cost, case when o.dr < 0.04 then round(i.sub * 0.1, 2) else 0 end disc,
    case when o.r < 0.02 then 'cancel' when o.r < 0.035 then 'cancel_refund' when o.r < 0.04 then 'cancel_kept' when o.r < 0.055 then 'refund' when o.r < 0.065 then 'unpaid' else 'ok' end kind,
    case when o.pay < 0.5 then 'cash' when o.pay < 0.85 then 'card' else 'transfer' end::app.payment_method method,
    case when o.cr < 0.6 then (select c.id from hc c where c.n = 1 + floor(o.cr * o.cr * (select count(*) from hc))::int) end customer, null::timestamptz back_at
  from ho o join (select id, sum(qty * price) sub, sum(qty * cost) cost from hi group by 1) i on i.id = o.id;
  -- المرتجع بعد التسليم: ساعات منه اليوم اللي بعده
  update hx set back_at = case kind when 'refund' then case when pay < 0.5 and day < v_today - 1 then at + interval '1 day' else at + interval '10 minutes' end when 'ok' then null when 'unpaid' then null else at + interval '5 minutes' end where true; -- where: الـ API في نسخة التجربة بيرفض update من غيرها

  insert into public.shifts (id, tenant_id, truck_id, opened_by, opened_at, closed_at, closed_by, opening_cash) select id, p_tenant, truck, runner, a, b, runner, 200 from hs;
  insert into public.orders (id, tenant_id, truck_id, number, business_day, customer_id, status, payment_status, payment_method, subtotal, discount_amount, total, cost_total, vat_rate, vat_amount,
    created_by, created_at, preparing_at, ready_at, paid_at, delivered_at, cancelled_at, cancelled_by, cancel_reason, refunded_at, refunded_by, refund_reason)
  select h.id, p_tenant, truck, n, day, customer, case when kind in ('ok', 'refund') then 'delivered' when kind = 'unpaid' then 'ready' else 'cancelled' end::app.order_status,
    case when kind in ('unpaid', 'cancel') then 'unpaid' when kind in ('refund', 'cancel_refund') then 'refunded' else 'paid' end::app.payment_status, method, sub, disc, sub - disc, cost,
    case when t.vat_number is null then 0 else 15 end, case when t.vat_number is null then 0 else round((sub - disc) * 15 / 115, 2) end, runner, at,
    case when prep > 0.05 then at + interval '1 minute' end, case when prep > 0.05 and kind not like 'cancel%' then at + (2 + prep * 12) * interval '1 minute' end,
    case when kind not in ('unpaid', 'cancel') then at end, case when kind in ('ok', 'refund') then at + interval '15 minutes' end,
    case when kind like 'cancel%' then back_at end, case when kind like 'cancel%' then runner end, case when kind like 'cancel%' then 'العميل مشي' end,
    case when kind = 'refund' then back_at end, case when kind = 'refund' then runner end, case when kind = 'refund' then 'الطلب غلط' end
  from hx h, public.tenants t where t.id = p_tenant;
  insert into public.order_items (tenant_id, order_id, product_id, name, qty, base_price, unit_price, unit_cost) select p_tenant, id, product, name, qty, price, price, cost from hi;
  insert into public.order_discounts (order_id, tenant_id, kind, value, base, amount, reason, given_by, at) select id, p_tenant, 'percent', 10, sub, disc, 'عميل دايم', runner, at from hx where disc > 0;
  insert into public.payments (tenant_id, truck_id, order_id, shift_id, kind, method, amount, bank_account_id, at, by)
  select p_tenant, truck, id, shift, 'sale', method, sub - disc, case when method = 'transfer' then (select b.id from public.bank_accounts b where b.tenant_id = p_tenant order by b.id limit 1) end, at, runner from hx where kind not in ('unpaid', 'cancel') and sub > disc;
  insert into public.payments (tenant_id, truck_id, order_id, shift_id, kind, method, amount, bank_account_id, at, by, reason)
  select p.tenant_id, p.truck_id, p.order_id, (select s.id from hs s where s.truck = p.truck_id and h.back_at between s.a and s.b), 'refund', p.method, -p.amount, p.bank_account_id, h.back_at, p.by, 'مرتجع'
  from public.payments p join hx h on h.id = p.order_id where h.kind in ('refund', 'cancel_refund');
  -- الدرج: مصروف وتسليم، والعدّ أحياناً ناقص
  insert into public.expenses (id, tenant_id, truck_id, category, amount, spent_on, created_by, created_at) select exp, p_tenant, truck, 'supplies', 30, day, runner, a + interval '1 hour' from hs;
  insert into public.cash_movements (tenant_id, truck_id, shift_id, kind, amount, category, expense_id, by, at) select p_tenant, truck, id, 'expense', 30, 'supplies', exp, runner, a + interval '1 hour' from hs;
  insert into public.expenses (tenant_id, truck_id, category, amount, spent_on, created_by, created_at)
  select distinct on (date_trunc('month', day), c.cat) p_tenant, null::uuid, c.cat::app.expense_category, c.amount, day, runner, a from hs, (values ('location', 3000), ('salaries', 5000.01)) c(cat, amount) order by date_trunc('month', day), c.cat, day;
  update public.shifts s set expected_cash = x.e, counted_cash = x.e - case when h.n % 9 = 0 then 25 else 0 end,
    summary = jsonb_build_object('cash', x.sales, 'cash_refunds', x.back, 'cash_expenses', 30, 'handovers', 0, 'difference', case when h.n % 9 = 0 then -25 else 0 end)
  from hs h, lateral (select 200 - 30 + coalesce(sum(p.amount), 0) e, coalesce(sum(p.amount) filter (where p.amount > 0), 0) sales, coalesce(-sum(p.amount) filter (where p.amount < 0), 0) back from public.payments p where p.shift_id = h.id and p.method = 'cash') x where s.id = h.id;
  insert into public.cash_movements (tenant_id, truck_id, shift_id, kind, amount, by, received_by, after_close, at)
  select p_tenant, h.truck, h.id, 'handover', s.counted_cash - 200, h.runner, h.runner, true, h.b + interval '1 minute' from hs h join public.shifts s on s.id = h.id where s.counted_cash > 200;
  update public.shifts s set opening_gap = 0 from hs h where s.id = h.id and h.n > 1;

  update public.customers c set total_paid = x.paid, orders_count = x.n from (select customer_id, coalesce(sum(total) filter (where payment_status = 'paid'), 0) paid, count(*) filter (where status <> 'cancelled') n
    from public.orders where tenant_id = p_tenant and customer_id is not null group by 1) x where c.id = x.customer_id;

  drop table hs, hp, hc, ho, hi, hx;
  set local session_replication_role = origin;
end $$;
