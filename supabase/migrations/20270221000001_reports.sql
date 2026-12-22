-- =====================================================================
-- المرحلة 6: تقارير المالك.
-- كل التقارير بتجمع من مصدر واحد: app.report_events (إيه اللي حصل، إمتى، وأثره كام).
-- فأي تقسيم (موظف، ساعة، عربة، طريقة) مجموعه = profit_report من غير حساب تاني.
-- work_mem = 32MB للتقرير وهو شغال بس: من غيره الترتيب بينزل على الهارد (سنة كاملة أبطأ مرتين).
-- مدير بس، وبيوم العربة (إلا الضريبة: بتاريخ التقويم زي الإقرار). الدوال security definer (التكلفة مقفولة على الأعمدة)، فكل جدول متفلتر بـ tenant_id.
-- =====================================================================

create index if not exists shifts_closed_at_idx on public.shifts (tenant_id, closed_at) where closed_at is not null;

-- ---------- 1) المصدر الواحد ----------
create or replace function app.report_guard(p_tenant uuid, p_from date, p_to date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 370 then raise exception 'invalid_range'; end if;
end $$;

-- سطر لكل أثر على الفلوس: دفعة، طلب اتباع، طلب اتلغى أو رجع، صنف اتشال بعد التجهيز.
-- اليوم والساعة محسوبين هنا (نداء app.business_day لكل سطر بطيء على سنة كاملة).
create or replace function app.report_events(p_tenant uuid, p_a timestamptz, p_b timestamptz, p_truck uuid)
returns table (src text, order_id uuid, truck_id uuid, staff uuid, customer_id uuid, by uuid, at timestamptz, day date, hour int,
               method text, bank uuid, amount numeric, vat numeric, cost numeric, waste numeric, discount numeric)
language sql stable security definer rows 50000 set search_path = '' as $$
  with cut as (select x.day_cutoff::interval v from public.tenants x where x.id = p_tenant),
  e as (
    select p.kind::text src, p.order_id, p.truck_id, o.created_by staff, o.customer_id, p.by, p.at, p.method::text as method, p.bank_account_id bank,
      p.amount, 0::numeric vat, 0::numeric cost, 0::numeric waste, 0::numeric discount
    from public.payments p join public.orders o on o.tenant_id = p_tenant and o.id = p.order_id
    where p.tenant_id = p_tenant and p.at >= p_a and p.at < p_b and (p_truck is null or p.truck_id = p_truck)
    union all
    select 'sold', o.id, o.truck_id, o.created_by, o.customer_id, o.created_by, o.paid_at, null, null, 0, o.vat_amount, o.cost_total, 0, o.discount_amount
    from public.orders o where o.tenant_id = p_tenant and o.paid_at >= p_a and o.paid_at < p_b and (p_truck is null or o.truck_id = p_truck)
    union all -- الضريبة والخصم يرجعوا لو الفلوس رجعت. والتكلفة تتنقل للهدر لو اتجهز
    select 'void', o.id, o.truck_id, o.created_by, o.customer_id, coalesce(o.refunded_by, o.cancelled_by), coalesce(o.refunded_at, o.cancelled_at), null, null, 0,
      case when o.payment_status::text = 'refunded' then -o.vat_amount else 0 end,
      case when o.paid_at is not null then -o.cost_total else 0 end,
      case when coalesce(o.preparing_at, o.ready_at) is not null then o.cost_total else 0 end,
      case when o.payment_status::text = 'refunded' then -o.discount_amount else 0 end
    from public.orders o
    where o.tenant_id = p_tenant and ((o.cancelled_at >= p_a and o.cancelled_at < p_b) or (o.refunded_at >= p_a and o.refunded_at < p_b)) and (p_truck is null or o.truck_id = p_truck)
    union all
    select 'removed', r.order_id, r.truck_id, o.created_by, o.customer_id, r.by, r.at, null, null, 0, 0, 0, r.qty * r.unit_cost, 0
    from public.order_removals r join public.orders o on o.tenant_id = p_tenant and o.id = r.order_id
    where r.tenant_id = p_tenant and r.wasted and r.at >= p_a and r.at < p_b and (p_truck is null or r.truck_id = p_truck)
  )
  select z.src, z.order_id, z.truck_id, z.staff, z.customer_id, z.by, z.at, (z.riyadh - cut.v)::date, date_part('hour', z.riyadh)::int, z.method, z.bank, z.amount, z.vat, z.cost, z.waste, z.discount
  from (select e.*, e.at at time zone 'Asia/Riyadh' riyadh from e offset 0) z cross join cut
$$;

-- نصيب كل صنف من إجمالي طلبه بعد الخصم. التقريب تراكمي، فمجموع الأصناف = إجمالي الطلب بالهللة.
-- المرتجع بالسالب، واللي اتلغى وفلوسه ما رجعتش: الإيراد يفضل، والكمية والتكلفة تطلع (بقت هدر)
create or replace function app.report_items(p_tenant uuid, p_a timestamptz, p_b timestamptz, p_truck uuid)
returns table (order_id uuid, item_id uuid, product_id uuid, name text, qty int, revenue numeric, vat numeric, cost numeric)
language sql stable security definer rows 50000 set search_path = '' as $$
  with o as (
    select x.id, x.total, x.subtotal, x.vat_amount, 1 money, 1 goods from public.orders x
    where x.tenant_id = p_tenant and x.paid_at >= p_a and x.paid_at < p_b and (p_truck is null or x.truck_id = p_truck)
    union all
    select x.id, x.total, x.subtotal, x.vat_amount, case when x.payment_status::text = 'refunded' then -1 else 0 end, -1 from public.orders x
    where x.tenant_id = p_tenant and x.paid_at is not null and ((x.cancelled_at >= p_a and x.cancelled_at < p_b) or (x.refunded_at >= p_a and x.refunded_at < p_b))
      and (p_truck is null or x.truck_id = p_truck)
  ),
  i as (
    select o.id, o.money, o.goods, o.total, o.subtotal, o.vat_amount, y.id item_id, y.product_id, y.name, y.qty, y.unit_cost, y.qty * y.unit_price amount,
      sum(y.qty * y.unit_price) over (partition by o.id, o.goods order by y.id rows unbounded preceding) upto
    from o join public.order_items y on y.tenant_id = p_tenant and y.order_id = o.id
  )
  select i.id, i.item_id, i.product_id, i.name, i.goods * i.qty,
    i.money * case when i.total = i.subtotal then i.amount else coalesce(round(i.upto * i.total / nullif(i.subtotal, 0), 2) - round((i.upto - i.amount) * i.total / nullif(i.subtotal, 0), 2), 0) end,
    i.money * case when i.vat_amount = 0 then 0 else coalesce(round(i.upto * i.vat_amount / nullif(i.subtotal, 0), 2) - round((i.upto - i.amount) * i.vat_amount / nullif(i.subtotal, 0), 2), 0) end,
    i.goods * i.qty * i.unit_cost
  from i
$$;

-- الأرقام اللي مش من الدفعات: عدد الطلبات والمصاريف. p_cut: لحد اللحظة دي بس (للمقارنة بيوم لسه ما خلصش)
create or replace function app.report_side(p_tenant uuid, p_from date, p_to date, p_truck uuid, p_cut timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(o) || to_jsonb(ex) from (
    select count(*) filter (where x.status <> 'cancelled') orders, count(*) filter (where x.status = 'cancelled') cancelled,
      coalesce(sum(x.total) filter (where x.payment_status = 'unpaid' and x.status <> 'cancelled'), 0) unpaid
    from public.orders x
    where x.tenant_id = p_tenant and x.business_day between p_from and p_to and (p_truck is null or x.truck_id = p_truck) and (p_cut is null or x.created_at < p_cut)
  ) o, (
    select coalesce(sum(e.amount) filter (where p_truck is null or e.truck_id = p_truck), 0) expenses, coalesce(sum(e.amount) filter (where e.truck_id is null), 0) general_expenses
    from public.expenses e where e.tenant_id = p_tenant and e.spent_on between p_from and p_to and (p_cut is null or e.spent_on < p_to or e.created_at < p_cut)
  ) ex
$$;

-- معادلة الأرباح في مكان واحد. n: مجاميع الدفعات، side: من report_side
create or replace function app.report_net(n jsonb, side jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select n || side || jsonb_build_object(
    'gross', x.revenue + x.refunds + x.discounts, 'net', x.net, 'margin_pct', round(x.net * 100 / nullif(x.revenue, 0), 1), 'avg_order', round((x.revenue + x.refunds) / nullif(x.sold, 0), 2))
  from (select y.*, y.revenue - y.vat - y.cost - y.waste - y.expenses net from jsonb_to_record(n || side) y(revenue numeric, refunds numeric, vat numeric, cost numeric, waste numeric, discounts numeric, sold int, expenses numeric)) x
$$;

create or replace function app.report_totals(p_tenant uuid, p_from date, p_to date, p_truck uuid, p_cut timestamptz default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.report_net(to_jsonb(ev), app.report_side(p_tenant, p_from, p_to, p_truck, p_cut)) from (
    select coalesce(sum(e.amount), 0) revenue, coalesce(-sum(e.amount) filter (where e.src = 'refund'), 0) refunds, coalesce(sum(e.vat), 0) vat,
      coalesce(sum(e.cost), 0) cost, coalesce(sum(e.waste), 0) waste, coalesce(sum(e.discount), 0) discounts, count(*) filter (where e.src = 'sold') sold
    from app.report_events(p_tenant, app.day_start(p_tenant, p_from), least(app.day_start(p_tenant, p_to + 1), p_cut), p_truck) e) ev
$$;

-- الدرج في لحظة: كل عربة وآخر وردية بدأت قبلها. اللي مقفولة: اللي اتعدّ − اللي اتسلّم بعده
create or replace function app.drawers(p_tenant uuid, p_at timestamptz, p_truck uuid)
returns table (truck_id uuid, shift_id uuid, is_open boolean, since timestamptz, staff uuid, cash numeric)
language sql stable security definer set search_path = '' as $$
  select s.truck_id, s.id, s.closed_at is null or s.closed_at >= p_at, case when s.closed_at < p_at then s.closed_at else s.opened_at end, s.opened_by,
    case when s.closed_at < p_at then s.counted_cash - (select coalesce(sum(m.amount), 0) from public.cash_movements m where m.tenant_id = p_tenant and m.shift_id = s.id and m.after_close and m.at < p_at)
      else s.opening_cash
        + (select coalesce(sum(p.amount), 0) from public.payments p where p.tenant_id = p_tenant and p.shift_id = s.id and p.method = 'cash' and p.at < p_at)
        + (select coalesce(sum(case when m.kind = 'in' then m.amount else -m.amount end), 0) from public.cash_movements m where m.tenant_id = p_tenant and m.shift_id = s.id and m.at < p_at) end
  from public.trucks t
  cross join lateral (select * from public.shifts x where x.tenant_id = p_tenant and x.truck_id = t.id and x.opened_at < p_at order by x.opened_at desc limit 1) s
  where t.tenant_id = p_tenant and (p_truck is null or t.id = p_truck)
$$;

-- الورديات اللي اتقفلت في فترة، والفرق بعد أي كاش وصل متأخر (= corrected_difference في shift_summary)
create or replace function app.closed_shifts(p_tenant uuid, p_a timestamptz, p_b timestamptz, p_truck uuid)
returns table (id uuid, truck_id uuid, opened_by uuid, closed_by uuid, opened_at timestamptz, closed_at timestamptz, expected numeric, counted numeric, difference numeric)
language sql stable security definer set search_path = '' as $$
  select x.id, x.truck_id, x.opened_by, x.closed_by, x.opened_at, x.closed_at, x.expected, x.counted_cash, x.counted_cash - x.expected
  from (
    select s.*, s.opening_cash
      + (select coalesce(sum(p.amount), 0) from public.payments p where p.tenant_id = p_tenant and p.shift_id = s.id and p.method = 'cash')
      + (select coalesce(sum(case when m.kind = 'in' then m.amount else -m.amount end), 0) from public.cash_movements m where m.tenant_id = p_tenant and m.shift_id = s.id and not m.after_close) expected
    from public.shifts s
    where s.tenant_id = p_tenant and s.closed_at >= p_a and s.closed_at < p_b and (p_truck is null or s.truck_id = p_truck)) x
$$;

-- ---------- 2) كسبت كام بجد؟ ----------
-- جديد: مقارنة، وإيراد وصافي كل يوم، ومتوسط الطلب، والمصاريف العامة. وربح الصنف بقى بعد الضريبة
-- يوم واحد بيتقارن بنفس اليوم الأسبوع اللي فات، والأطول باللي قبله بنفس الطول. ولو لسه ما خلصش: لحد نفس الساعة
create or replace function public.profit_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz; v_shift int; v_cut timestamptz; v_prev jsonb;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  v_a := app.day_start(p_tenant, p_from);
  v_b := app.day_start(p_tenant, p_to + 1);
  v_shift := case when p_from = p_to then 7 else p_to - p_from + 1 end;
  if v_b > now() then v_cut := now() - make_interval(days => v_shift); end if;

  v_prev := app.report_totals(p_tenant, p_from - v_shift, p_to - v_shift, p_truck, v_cut);

  with ev as materialized (select * from app.report_events(p_tenant, v_a, v_b, p_truck)),
  o as (
    select x.id, x.status, x.created_by, x.created_at, x.business_day from public.orders x
    where x.tenant_id = p_tenant and x.business_day between p_from and p_to and (p_truck is null or x.truck_id = p_truck) and x.status <> 'cancelled'
  ),
  n as ( -- نفس مجاميع report_totals، من السطور اللي اتقرت مرة واحدة
    select coalesce(sum(amount), 0) revenue, coalesce(-sum(amount) filter (where src = 'refund'), 0) refunds, coalesce(sum(vat), 0) vat, coalesce(sum(cost), 0) cost, coalesce(sum(waste), 0) waste,
      coalesce(sum(discount), 0) discounts, count(*) filter (where src = 'sold') sold from ev
  ),
  ex as (
    select e.category, e.spent_on, e.amount from public.expenses e
    where e.tenant_id = p_tenant and e.spent_on between p_from and p_to and (p_truck is null or e.truck_id = p_truck)
  )
  select app.report_net((select to_jsonb(n) from n), app.report_side(p_tenant, p_from, p_to, p_truck, null)) || jsonb_build_object(
    'partial', v_cut is not null,
    'previous', v_prev || jsonb_build_object('from', p_from - v_shift, 'to', p_to - v_shift),
    'by_method', (select coalesce(jsonb_object_agg(method, s), '{}'::jsonb) from (select method, sum(amount) s from ev where method is not null group by 1) x),
    'transfers', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.bank, 'label', coalesce(b.label, 'بدون حساب'), 'total', x.s, 'count', x.c) order by x.s desc), '[]'::jsonb)
      from (select bank, sum(amount) s, count(distinct order_id) filter (where amount > 0) c from ev where method = 'transfer' group by 1) x
      left join public.bank_accounts b on b.tenant_id = p_tenant and b.id = x.bank where x.s <> 0),
    'top_products', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.revenue desc), '[]'::jsonb) from (
        select i.name, sum(i.qty) qty, sum(i.revenue) revenue, sum(i.revenue - i.vat - i.cost) profit
        from app.report_items(p_tenant, v_a, v_b, p_truck) i group by i.name having sum(i.qty) > 0 order by 3 desc limit 8) t),
    'hours', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'orders', c) order by h), '[]'::jsonb)
      from (select extract(hour from created_at at time zone 'Asia/Riyadh')::int h, count(*) c from o group by 1) x),
    'staff', (
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(m.display_name, 'غير محدد'), 'orders', x.c, 'sales', x.s) order by x.s desc), '[]'::jsonb)
      from (
        select uid, sum(c)::int c, sum(s) s from (
          select created_by uid, count(*) c, 0::numeric s from o group by 1
          union all
          select staff, 0, sum(amount) from ev where src in ('sale', 'refund', 'correction') group by 1) z
        group by 1) x
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = x.uid),
    'customers', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'plate', c.plate, 'car', concat_ws(' · ', c.car_type, c.car_color), 'orders', x.n, 'paid', x.s) order by x.s desc), '[]'::jsonb)
      from (select customer_id, count(*) filter (where src = 'sold') n, sum(amount) s from ev where customer_id is not null group by 1 having sum(amount) > 0 order by 3 desc limit 5) x
      join public.customers c on c.tenant_id = p_tenant and c.id = x.customer_id),
    'expenses_by', (select coalesce(jsonb_object_agg(category, s), '{}'::jsonb) from (select category, sum(amount) s from ex group by 1) x),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object('day', g::date, 'revenue', coalesce(x.s, 0), 'net', coalesce(x.net, 0) - coalesce(y.s, 0), 'orders', coalesce(z.c, 0)) order by g), '[]'::jsonb)
      from generate_series(p_from, p_to, interval '1 day') g
      left join (select day, sum(amount) s, sum(amount - vat - cost - waste) net from ev group by 1) x on x.day = g::date
      left join (select spent_on, sum(amount) s from ex group by 1) y on y.spent_on = g::date
      left join (select business_day, count(*) c from o group by 1) z on z.business_day = g::date)
  ) into r;
  return r || jsonb_build_object('change', jsonb_build_object(
    'net', (r ->> 'net')::numeric - (v_prev ->> 'net')::numeric, 'revenue', (r ->> 'revenue')::numeric - (v_prev ->> 'revenue')::numeric,
    'revenue_pct', round(((r ->> 'revenue')::numeric - (v_prev ->> 'revenue')::numeric) * 100 / nullif((v_prev ->> 'revenue')::numeric, 0))));
end $$;

-- ---------- 3) فلوسي فين؟ ----------
-- أول المدة + الحركة = آخر المدة. أي باقي بيظهر في unexplained وما يختفيش
create or replace function public.cash_flow_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  v_a := app.day_start(p_tenant, p_from);
  v_b := app.day_start(p_tenant, p_to + 1);

  with pay as (
    select x.* from public.payments x where x.tenant_id = p_tenant and x.at >= v_a and x.at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  mv as (
    select x.* from public.cash_movements x where x.tenant_id = p_tenant and x.at >= v_a and x.at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  sh as (select * from app.closed_shifts(p_tenant, v_a, v_b, p_truck)),
  op as ( -- كل وردية بدأت: كام كان في الدرج قبلها
    select s.opening_cash, d.cash before from public.shifts s
    left join lateral (select x.cash from app.drawers(p_tenant, s.opened_at, s.truck_id) x) d on true
    where s.tenant_id = p_tenant and s.opened_at >= v_a and s.opened_at < v_b and (p_truck is null or s.truck_id = p_truck)
  ),
  n as (
    select coalesce((select sum(cash) from app.drawers(p_tenant, v_a, p_truck)), 0) opening,
      coalesce((select sum(cash) from app.drawers(p_tenant, v_b, p_truck)), 0) closing,
      coalesce((select sum(amount) from pay where method = 'cash' and kind = 'sale' and shift_id is not null), 0) sales,
      coalesce((select sum(amount) from pay where method = 'cash' and kind = 'refund' and shift_id is not null), 0) refunds,
      coalesce((select sum(amount) from pay where method = 'cash' and kind = 'correction' and shift_id is not null), 0) corrections,
      coalesce((select sum(amount) from pay where method = 'cash' and shift_id is null), 0) outside,
      -- كاش اتباع بدون نت بين ورديتين ودخل درج اللي بعدها. لو الفترة خلصت بين البيعة وفتح الوردية: يطلع من هنا ويدخل هناك
      coalesce((select sum(p.amount) from public.payments p join public.shifts s on s.tenant_id = p_tenant and s.id = p.shift_id
        where p.tenant_id = p_tenant and p.method = 'cash' and p.at < v_a and s.opened_at >= v_a and s.opened_at < v_b and (p_truck is null or p.truck_id = p_truck)), 0)
      - coalesce((select sum(p.amount) from pay p join public.shifts s on s.tenant_id = p_tenant and s.id = p.shift_id where p.method = 'cash' and s.opened_at >= v_b), 0) carried,
      coalesce((select sum(opening_cash) from op where before is null), 0) first_float,
      coalesce((select sum(opening_cash - before) from op where before is not null), 0) opening_gaps,
      coalesce((select sum(amount) from mv where kind = 'in'), 0) added,
      coalesce((select -sum(amount) from mv where kind = 'expense'), 0) expenses,
      coalesce((select -sum(amount) from mv where kind = 'handover'), 0) handovers,
      coalesce((select sum(difference) from sh), 0) differences
  )
  select to_jsonb(n) || jsonb_build_object(
    'unexplained', n.closing - n.opening - n.sales - n.refunds - n.corrections - n.carried - n.first_float - n.opening_gaps - n.added - n.expenses - n.handovers - n.differences,
    'card', coalesce((select sum(amount) from pay where method = 'card'), 0),
    'transfer', coalesce((select sum(amount) from pay where method = 'transfer'), 0),
    'banks', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.bank_account_id, 'label', coalesce(b.label, 'بدون حساب'), 'account', right(b.account, 4), 'total', x.s, 'count', x.c) order by x.s desc), '[]'::jsonb)
      from (select bank_account_id, sum(amount) s, count(distinct order_id) c from pay where method = 'transfer' group by 1) x
      left join public.bank_accounts b on b.tenant_id = p_tenant and b.id = x.bank_account_id),
    'received', (
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(m.display_name, 'غير محدد'), 'total', x.s, 'count', x.c) order by x.s desc), '[]'::jsonb)
      from (select received_by, sum(amount) s, count(*) filter (where reverses is null) c from mv where kind = 'handover' group by 1) x
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = x.received_by where x.s <> 0),
    'drawers', (
      select coalesce(jsonb_agg(jsonb_build_object('truck', t.name, 'cash', d.cash, 'open', d.is_open, 'staff', m.display_name) order by t.created_at), '[]'::jsonb)
      from app.drawers(p_tenant, v_b, p_truck) d join public.trucks t on t.tenant_id = p_tenant and t.id = d.truck_id
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = d.staff),
    'shifts', (
      select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'truck', t.name, 'staff', coalesce(m.display_name, 'غير محدد'), 'closed_by', coalesce(c.display_name, 'غير محدد'),
        'opened_at', s.opened_at, 'closed_at', s.closed_at, 'expected', s.expected, 'counted', s.counted, 'difference', s.difference) order by s.closed_at desc), '[]'::jsonb)
      from sh s join public.trucks t on t.tenant_id = p_tenant and t.id = s.truck_id
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = s.opened_by
      left join public.memberships c on c.tenant_id = p_tenant and c.user_id = s.closed_by)
  ) into r from n;
  return r;
end $$;

-- ---------- 4) شغل الموظفين ----------
-- المبيعات لصاحب الطلب، والإلغاء والمرتجع والتصحيح للي عمله، والخصم للي أداه، والعجز للي فتح الوردية
create or replace function public.staff_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz; k public.alert_rules;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  v_a := app.day_start(p_tenant, p_from);
  v_b := app.day_start(p_tenant, p_to + 1);
  k := app.alert_rules_of(p_tenant);

  with ev as materialized (select * from app.report_events(p_tenant, v_a, v_b, p_truck)),
  o as (
    select x.created_by, x.cancelled_by, x.status, x.total from public.orders x
    where x.tenant_id = p_tenant and x.business_day between p_from and p_to and (p_truck is null or x.truck_id = p_truck)
  ),
  z as (
    select staff uid, sum(amount) sales, sum(amount) filter (where src <> 'refund') taken, count(*) filter (where src = 'sold') sold, 0 orders, 0::numeric refunds, 0 refund_count,
      0::numeric discounts, 0 cancelled, 0::numeric cancelled_total, 0 corrections, 0 removed, 0 shifts, 0::numeric shortage, 0::numeric overage, 0 short_shifts from ev group by 1
    union all select created_by, 0, 0, 0, count(*), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 from o where status <> 'cancelled' group by 1
    union all select cancelled_by, 0, 0, 0, 0, 0, 0, 0, count(*), sum(total), 0, 0, 0, 0, 0, 0 from o where status = 'cancelled' group by 1
    union all select by, 0, 0, 0, 0, -sum(amount), count(distinct order_id), 0, 0, 0, 0, 0, 0, 0, 0, 0 from ev where src = 'refund' group by 1
    union all select by, 0, 0, 0, 0, 0, 0, 0, 0, 0, count(distinct (order_id, at)), 0, 0, 0, 0, 0 from ev where src = 'correction' group by 1
    union all select by, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, count(*), 0, 0, 0, 0 from ev where src = 'removed' group by 1
    union all
    select coalesce(d.given_by, ev.staff), 0, 0, 0, 0, 0, 0, sum(ev.discount), 0, 0, 0, 0, 0, 0, 0, 0
    from ev left join public.order_discounts d on d.tenant_id = p_tenant and d.order_id = ev.order_id where ev.discount <> 0 group by 1
    union all
    select opened_by, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, count(*), coalesce(sum(difference) filter (where difference < 0), 0), coalesce(sum(difference) filter (where difference > 0), 0), count(*) filter (where difference <= -1)
    from app.closed_shifts(p_tenant, v_a, v_b, p_truck) group by 1
  ),
  s as (
    select uid, sum(sales) sales, sum(orders)::int orders, sum(refunds) refunds, sum(refund_count)::int refund_count, sum(discounts) discounts, sum(cancelled)::int cancelled,
      sum(cancelled_total) cancelled_total, sum(corrections)::int corrections, sum(removed)::int removed, sum(shifts)::int shifts, sum(shortage) shortage, sum(overage) overage,
      sum(short_shifts)::int short_shifts, round(sum(taken) / nullif(sum(sold), 0), 2) avg_order, sum(taken) taken
    from z group by 1
  )
  select jsonb_build_object('staff', coalesce(jsonb_agg((to_jsonb(s) - 'taken') || jsonb_build_object(
      'name', coalesce(m.display_name, 'غير محدد'), 'role', m.role, 'active', coalesce(m.active, false),
      -- نفس حدود التنبيهات اللي المالك ظبطها
      'flags', to_jsonb(array_remove(array[
        case when s.shortage < -k.shortage_limit then 'shortage' end,
        case when s.cancelled >= k.cancel_min and s.cancelled * 100 > k.cancel_pct * greatest(s.orders, s.cancelled) then 'cancels' end,
        case when s.discounts > 0 and s.discounts * 100 > k.discount_pct * (s.taken + s.discounts) then 'discounts' end], null))) order by s.sales desc, m.display_name), '[]'::jsonb))
    into r from s left join public.memberships m on m.tenant_id = p_tenant and m.user_id = s.uid;
  return r;
end $$;

-- ---------- 5) أبيع إيه؟ ----------
-- المقارنة بمنيو العربة نفسها: «بيتطلب» = 70% من متوسط الكمية فأكتر، و«مكسبه عالي» = ربح القطعة من المتوسط فأكتر.
-- قبل 30 طلب: early. تكلفة صفر: no_cost. اتضاف من أقل من أسبوعين وما اتباعش: new
create or replace function public.menu_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  v_a := app.day_start(p_tenant, p_from);
  v_b := app.day_start(p_tenant, p_to + 1);

  with it as materialized (select * from app.report_items(p_tenant, v_a, v_b, p_truck)),
  tot as (
    select coalesce(sum(e.amount), 0) revenue, coalesce(sum(e.vat), 0) vat, coalesce(sum(e.cost), 0) cost, count(*) filter (where e.src = 'sold') sold
    from app.report_events(p_tenant, v_a, v_b, p_truck) e
  ),
  per as (select i.product_id, max(i.name) as name, sum(i.qty)::int qty, sum(i.revenue) revenue, sum(i.vat) vat, sum(i.cost) cost from it i group by i.product_id, case when i.product_id is null then i.name end),
  x as (
    select coalesce(i.product_id, p.id) id, coalesce(p.name, i.name) as name, p.created_at, p.price, coalesce(i.qty, 0) qty, coalesce(i.revenue, 0) revenue, coalesce(i.vat, 0) vat, coalesce(i.cost, 0) cost
    from per i full join (select q.id, q.name, q.active, q.created_at, q.price from public.products q where q.tenant_id = p_tenant) p on p.id = i.product_id
    where i.qty is not null or p.active
  ),
  avgs as (
    select avg(qty) filter (where qty > 0) qty, sum(revenue - vat - cost) filter (where cost > 0 and qty > 0) / nullif(sum(qty) filter (where cost > 0 and qty > 0), 0) unit_profit from x
  ),
  c as (
    select x.*, x.revenue - x.vat - x.cost profit, round((x.revenue - x.vat - x.cost) / nullif(x.qty, 0), 2) unit_profit,
      round((x.revenue - x.vat - x.cost) * 100 / nullif(x.revenue - x.vat, 0), 1) margin_pct,
      case when tot.sold < 30 then 'early' when x.qty > 0 and x.cost <= 0 then 'no_cost'
        when x.qty <= 0 and x.created_at > now() - interval '14 days' then 'new' when x.qty <= 0 then 'dog'
        when x.qty >= 0.7 * avgs.qty then case when (x.revenue - x.vat - x.cost) / x.qty >= avgs.unit_profit then 'star' else 'thin' end
        else case when (x.revenue - x.vat - x.cost) / x.qty >= avgs.unit_profit then 'hidden' else 'dog' end end as class
    from x, avgs, tot
  )
  select jsonb_build_object('sold', tot.sold, 'revenue', tot.revenue, 'profit', tot.revenue - tot.vat - tot.cost,
    'products', (select coalesce(jsonb_agg(to_jsonb(c) - array['vat', 'created_at'] order by c.revenue desc, c.qty desc, c.name), '[]'::jsonb) from c),
    -- فلوس على طلبات من غير أصناف (بيانات قديمة): سطر لوحده
    'other', jsonb_build_object('revenue', tot.revenue - (select coalesce(sum(revenue), 0) from x), 'profit', tot.revenue - tot.vat - tot.cost - (select coalesce(sum(revenue - vat - cost), 0) from x)),
    'options', (
      select coalesce(jsonb_agg(to_jsonb(y) order by y.profit desc, y.qty desc), '[]'::jsonb) from (
        select a.name, sum(i.qty)::int qty, round(sum(i.qty * a.unit_price * (o.total) / nullif(o.subtotal, 0)), 2) revenue,
          round(sum(i.qty * (coalesce(a.unit_price * (o.total - o.vat_amount) / nullif(o.subtotal, 0), 0) - a.unit_cost)), 2) profit
        from (select * from public.order_item_options q where q.tenant_id = p_tenant and not q.is_default and (q.unit_price > 0 or q.unit_cost > 0)) a
        join it i on i.item_id = a.order_item_id join public.orders o on o.tenant_id = p_tenant and o.id = i.order_id group by a.name having sum(i.qty) > 0 order by 4 desc limit 12) y)
  ) into r from tot;
  return r;
end $$;

-- ---------- 6) أشتغل إمتى؟ ----------
-- نقطة التعادل من آخر 30 يوم كاملين: الثابت (إيجار ورواتب) على أيام الشغل ÷ اللي بيفضل من كل ريال بعد الضريبة والتكلفة وباقي المصاريف
create or replace function app.break_even(p_tenant uuid, p_truck uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_to date := app.business_day(p_tenant, now()) - 1; v_from date := app.business_day(p_tenant, now()) - 30;
  n jsonb; v_days int; v_fixed numeric; v_general numeric; v_other numeric; v_share numeric := 1; v_margin numeric; v_rev numeric; v_all numeric;
begin
  n := app.report_totals(p_tenant, v_from, v_to, p_truck);
  v_rev := (n ->> 'revenue')::numeric;
  if p_truck is not null then
    v_all := (app.report_totals(p_tenant, v_from, v_to, null) ->> 'revenue')::numeric;
    v_share := coalesce(greatest(v_rev, 0) / nullif(v_all, 0), 0);
  end if;
  select count(distinct x.business_day) into v_days from public.orders x
  where x.tenant_id = p_tenant and x.business_day between v_from and v_to and x.status <> 'cancelled' and (p_truck is null or x.truck_id = p_truck);
  select coalesce(sum(case when e.truck_id is null then e.amount * v_share else e.amount end) filter (where e.category in ('location', 'salaries')), 0),
         coalesce(sum(case when e.truck_id is null then e.amount * v_share else e.amount end) filter (where e.category not in ('location', 'salaries')), 0)
    into v_fixed, v_other
  from public.expenses e where e.tenant_id = p_tenant and e.spent_on between v_from and v_to and (p_truck is null or e.truck_id = p_truck or e.truck_id is null);
  if v_days < 7 or v_rev <= 0 then return jsonb_build_object('status', 'early', 'work_days', v_days); end if;
  if v_fixed <= 0 then return jsonb_build_object('status', 'no_fixed', 'work_days', v_days); end if;
  v_margin := (v_rev - (n ->> 'vat')::numeric - (n ->> 'cost')::numeric - (n ->> 'waste')::numeric - v_other) / v_rev;
  return jsonb_build_object('status', case when v_margin > 0 then 'ok' else 'loss' end, 'work_days', v_days, 'fixed', round(v_fixed, 2), 'fixed_per_day', round(v_fixed / v_days, 2),
    'margin_pct', round(v_margin * 100, 1), 'sales_needed', case when v_margin > 0 then ceil(v_fixed / v_days / v_margin) end, 'avg_sales', round(v_rev / v_days, 2));
end $$;

create or replace function public.heatmap_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  with z as ( -- dow: يوم العربة (الواحدة بالليل بعد الجمعة = لسه جمعة). 0 = الأحد
    select extract(dow from e.day)::int dow, e.hour, e.amount revenue, 0 orders
    from app.report_events(p_tenant, app.day_start(p_tenant, p_from), app.day_start(p_tenant, p_to + 1), p_truck) e where e.amount <> 0
    union all
    select extract(dow from o.business_day)::int, extract(hour from o.created_at at time zone 'Asia/Riyadh')::int, 0, 1 from public.orders o
    where o.tenant_id = p_tenant and o.business_day between p_from and p_to and (p_truck is null or o.truck_id = p_truck) and o.status <> 'cancelled'
  )
  select jsonb_build_object(
    'cells', (select coalesce(jsonb_agg(to_jsonb(c) order by c.dow, c.hour), '[]'::jsonb) from (select dow, hour, sum(revenue) revenue, sum(orders)::int orders from z group by 1, 2) c),
    'dows', (
      select jsonb_agg(jsonb_build_object('dow', d.dow, 'days', d.days, 'revenue', coalesce(c.revenue, 0), 'orders', coalesce(c.orders, 0), 'avg', round(coalesce(c.revenue, 0) / d.days, 2)) order by d.dow)
      from (select extract(dow from g)::int dow, count(*) days from generate_series(p_from, least(p_to, greatest(p_from, app.business_day(p_tenant, now()))), interval '1 day') g group by 1) d
      left join (select dow, sum(revenue) revenue, sum(orders)::int orders from z group by 1) c on c.dow = d.dow),
    'break_even', app.break_even(p_tenant, p_truck)) into r;
  return r;
end $$;

-- ---------- 7) أنهي عربة أحسن؟ ----------
-- المصاريف العامة (من غير عربة) موزعة على حسب المبيعات بتقريب تراكمي، فالمجموع = صافي profit_report بالهللة
create or replace function public.trucks_report(p_tenant uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  with ev as (
    select truck_id, sum(amount) revenue, sum(vat) vat, sum(cost) cost, sum(waste) waste, -sum(amount) filter (where src = 'refund') refunds, count(*) filter (where src = 'sold') sold
    from app.report_events(p_tenant, app.day_start(p_tenant, p_from), app.day_start(p_tenant, p_to + 1), null) group by 1
  ),
  o as (
    select x.truck_id, count(*) orders, count(distinct x.business_day) days from public.orders x
    where x.tenant_id = p_tenant and x.business_day between p_from and p_to and x.status <> 'cancelled' group by 1
  ),
  ex as (select e.truck_id, sum(e.amount) amount from public.expenses e where e.tenant_id = p_tenant and e.spent_on between p_from and p_to group by 1),
  t as (
    select k.id, k.name, k.created_at, coalesce(ev.revenue, 0) revenue, coalesce(ev.vat, 0) vat, coalesce(ev.cost, 0) cost, coalesce(ev.waste, 0) waste, coalesce(ex.amount, 0) expenses,
      coalesce(o.orders, 0) orders, coalesce(o.days, 0) days, round((coalesce(ev.revenue, 0) + coalesce(ev.refunds, 0)) / nullif(ev.sold, 0), 2) avg_order
    from public.trucks k left join ev on ev.truck_id = k.id left join o on o.truck_id = k.id left join ex on ex.truck_id = k.id
    where k.tenant_id = p_tenant and (k.active or ev.truck_id is not null or o.truck_id is not null or ex.truck_id is not null)
  ),
  w as ( -- الوزن: المبيعات، ولو مفيش مبيعات خالص بالتساوي
    select t.*, case when (select sum(greatest(q.revenue, 0)) from t q) > 0 then greatest(t.revenue, 0) else 1 end weight from t
  ),
  g as (select coalesce((select amount from ex where truck_id is null), 0) amount),
  s as (
    select w.*, coalesce(round(g.amount * sum(w.weight) over u / nullif(sum(w.weight) over (), 0), 2) - round(g.amount * (sum(w.weight) over u - w.weight) / nullif(sum(w.weight) over (), 0), 2), 0) shared
    from w, g window u as (order by w.created_at, w.id)
  )
  select jsonb_build_object('general_expenses', (select amount from g),
    'trucks', coalesce(jsonb_agg((to_jsonb(s) - array['weight', 'created_at']) || jsonb_build_object('net', s.revenue - s.vat - s.cost - s.waste - s.expenses - s.shared,
      'per_day', round(s.revenue / nullif(s.days, 0), 2)) order by s.revenue - s.vat - s.cost - s.waste - s.expenses - s.shared desc), '[]'::jsonb)) into r from s;
  return r;
end $$;

-- ---------- 8) عملائي؟ ----------
-- جديد = أول طلب ليه جوه الفترة. «بطّل ييجي» = طلب مرتين على الأقل وآخر طلب من أكتر من 30 يوم (حالته دلوقتي، مش جوه الفترة)
create or replace function public.customers_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  with h as materialized (
    select o.customer_id, min(o.business_day) first_day, max(o.created_at) last_at, count(*) n, coalesce(sum(o.total) filter (where o.payment_status = 'paid'), 0) spent
    from public.orders o where o.tenant_id = p_tenant and o.customer_id is not null and o.status <> 'cancelled' and (p_truck is null or o.truck_id = p_truck) group by 1
  ),
  z as (
    select e.customer_id, sum(e.amount) revenue, 0 orders from app.report_events(p_tenant, app.day_start(p_tenant, p_from), app.day_start(p_tenant, p_to + 1), p_truck) e group by 1
    union all
    select o.customer_id, 0, count(*) from public.orders o
    where o.tenant_id = p_tenant and o.business_day between p_from and p_to and o.status <> 'cancelled' and (p_truck is null or o.truck_id = p_truck) group by 1
  ),
  c as (
    select z.customer_id, case when z.customer_id is null then 'unknown' when h.first_day between p_from and p_to then 'new' else 'returning' end seg, sum(z.revenue) revenue, sum(z.orders)::int orders
    from z left join h on h.customer_id = z.customer_id group by 1, 2
  ),
  lost as (select h.* from h where h.n >= 2 and h.last_at < now() - interval '30 days')
  select jsonb_build_object(
    'segments', (select jsonb_agg(jsonb_build_object('key', k.key, 'customers', coalesce(x.customers, 0), 'orders', coalesce(x.orders, 0), 'revenue', coalesce(x.revenue, 0)) order by k.n)
      from (values (1, 'new'), (2, 'returning'), (3, 'unknown')) k(n, key)
      left join (select seg, count(customer_id) filter (where orders > 0) customers, sum(orders) orders, sum(revenue) revenue from c group by 1) x on x.seg = k.key),
    'top', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.revenue desc), '[]'::jsonb) from (
        select u.id, u.plate, concat_ws(' · ', u.car_type, u.car_color) car, right(u.phone, 3) phone_hint, c.orders, c.revenue from c
        join public.customers u on u.tenant_id = p_tenant and u.id = c.customer_id where c.revenue > 0 order by c.revenue desc limit 10) x),
    'lost_count', (select count(*) from lost),
    'lost_spent', (select coalesce(sum(spent), 0) from lost),
    'lost', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.spent desc), '[]'::jsonb) from (
        select u.id, u.plate, concat_ws(' · ', u.car_type, u.car_color) car, u.phone, l.n orders, l.spent, l.last_at, (extract(epoch from now() - l.last_at) / 86400)::int days from lost l
        join public.customers u on u.tenant_id = p_tenant and u.id = l.customer_id order by l.spent desc limit 20) x)
  ) into r;
  return r;
end $$;

-- ---------- 9) المطبخ؟ ----------
-- من تسجيل الطلب لحد «جاهز». اللي ما ينفعش يتقاس (اترفع متأخر، اتعدّل، أو اتنسي أكتر من 3 ساعات) بيتعدّ في untimed
create or replace function app.kitchen_times(p_tenant uuid, p_from date, p_to date, p_truck uuid)
returns table (order_id uuid, hour int, minutes numeric)
language sql stable security definer rows 20000 set search_path = '' as $$
  select o.id, extract(hour from o.created_at at time zone 'Asia/Riyadh')::int,
    case when o.ready_at > o.created_at and o.ready_at < o.created_at + interval '3 hours' and o.edited_at is null
           and (o.device_created_at is null or o.created_at - o.device_created_at < interval '5 minutes')
         then extract(epoch from o.ready_at - o.created_at) / 60 end
  from public.orders o
  where o.tenant_id = p_tenant and o.business_day between p_from and p_to and (p_truck is null or o.truck_id = p_truck) and o.status <> 'cancelled'
$$;

create or replace function public.kitchen_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  with k as materialized (select * from app.kitchen_times(p_tenant, p_from, p_to, p_truck))
  select jsonb_build_object('timed', count(minutes), 'untimed', count(*) - count(minutes), 'avg', round(avg(minutes), 1),
    'median', round(percentile_cont(0.5) within group (order by minutes)::numeric, 1), 'slow_10pct', round(percentile_cont(0.9) within group (order by minutes)::numeric, 1),
    'late', count(*) filter (where minutes > 10),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('hour', h.hour, 'avg', h.a, 'orders', h.n) order by h.hour), '[]'::jsonb)
              from (select hour, round(avg(minutes), 1) a, count(minutes) n from k where minutes is not null group by 1) h)) into r from k;
  return r;
end $$;

-- ---------- 10) الضريبة؟ ----------
-- بتاريخ التقويم (نص الليل في الرياض) مش يوم العربة: بيعة 1 الفجر أول يناير في الربع الجديد، زي تاريخ فاتورتها
create or replace function app.calendar_start(d date) returns timestamptz language sql immutable set search_path = '' as $$ select d::timestamp at time zone 'Asia/Riyadh' $$;
revoke execute on function app.calendar_start(date) from public, anon, authenticated;

create or replace function public.vat_report(p_tenant uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  v_a := app.calendar_start(p_from);
  v_b := app.calendar_start(p_to + 1);
  with ev as materialized (select * from app.report_events(p_tenant, v_a, v_b, null)),
  z as (
    select date_trunc('month', e.at at time zone 'Asia/Riyadh')::date as month, o.vat_amount > 0 taxed,
      coalesce(sum(e.amount) filter (where e.src <> 'refund'), 0) sales, coalesce(sum(e.vat) filter (where e.src = 'sold'), 0) sales_vat,
      coalesce(-sum(e.amount) filter (where e.src = 'refund'), 0) refunds, coalesce(-sum(e.vat) filter (where e.src = 'void'), 0) refunds_vat
    from ev e join public.orders o on o.tenant_id = p_tenant and o.id = e.order_id group by 1, 2
  ),
  m as (
    select month, coalesce(sum(sales - sales_vat) filter (where taxed), 0) taxable, coalesce(sum(sales_vat), 0) sales_vat, coalesce(sum(refunds - refunds_vat) filter (where taxed), 0) refunds,
      coalesce(sum(refunds_vat), 0) refunds_vat, coalesce(sum(sales - refunds) filter (where not taxed), 0) untaxed, coalesce(sum(sales_vat - refunds_vat), 0) vat
    from z group by 1
  )
  select jsonb_build_object(
    'taxable', coalesce(sum(taxable), 0), 'sales_vat', coalesce(sum(sales_vat), 0), 'refunds', coalesce(sum(refunds), 0), 'refunds_vat', coalesce(sum(refunds_vat), 0),
    'untaxed', coalesce(sum(untaxed), 0), 'vat', coalesce(sum(vat), 0), 'net_taxable', coalesce(sum(taxable - refunds), 0),
    'months', coalesce(jsonb_agg(to_jsonb(m) order by month), '[]'::jsonb),
    'registered', (select x.vat_number is not null from public.tenants x where x.id = p_tenant),
    'no_invoice', (select count(*) from ev e join public.orders o on o.tenant_id = p_tenant and o.id = e.order_id
                   where e.src = 'sold' and o.vat_amount > 0 and not exists (select 1 from public.invoices i where i.tenant_id = p_tenant and i.order_id = o.id))) into r from m;
  return r;
end $$;

-- ---------- 11) الطلبات اللي عملت الرقم ----------
-- total = نفس الرقم اللي اتداس عليه بالظبط. الفلتر: metric (إيه الرقم) + أي تقسيم
-- calendar: ضريبة الإقرار (تاريخ التقويم). من غيره: ضريبة تقرير الأرباح (يوم العربة). واللي من غير فاتورة دايماً بالتقويم
create or replace function public.report_orders(p_tenant uuid, p_from date, p_to date, p_truck uuid default null, p_filter jsonb default '{}', p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz; v_metric text := coalesce(p_filter ->> 'metric', 'revenue'); v_method text := p_filter ->> 'method'; v_bank text := p_filter ->> 'bank';
  v_staff uuid := (p_filter ->> 'staff')::uuid; v_hour int := (p_filter ->> 'hour')::int; v_dow int := (p_filter ->> 'dow')::int; v_product uuid := (p_filter ->> 'product')::uuid;
  v_customer uuid := (p_filter ->> 'customer')::uuid; v_seg text := p_filter ->> 'seg';
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  if v_metric not in ('revenue', 'refunds', 'corrections', 'vat', 'cost', 'waste', 'discounts', 'orders', 'cancelled', 'unpaid', 'product', 'slow', 'no_invoice') then raise exception 'invalid_metric'; end if;
  if v_seg is not null and v_seg not in ('new', 'returning', 'unknown') then raise exception 'invalid_metric'; end if;
  if v_metric = 'no_invoice' or (v_metric = 'vat' and p_filter ->> 'calendar' = '1') then
    v_a := app.calendar_start(p_from);
    v_b := app.calendar_start(p_to + 1);
  else
    v_a := app.day_start(p_tenant, p_from);
    v_b := app.day_start(p_tenant, p_to + 1);
  end if;

  with hit as (
    -- أرقام الفلوس: من نفس السطور
    select e.order_id id, sum(case v_metric when 'vat' then e.vat when 'cost' then e.cost when 'waste' then e.waste when 'discounts' then e.discount when 'refunds' then -e.amount else e.amount end) amount, null::numeric minutes
    from app.report_events(p_tenant, v_a, v_b, p_truck) e left join public.order_discounts d on v_metric = 'discounts' and d.tenant_id = p_tenant and d.order_id = e.order_id
    where v_metric in ('revenue', 'refunds', 'corrections', 'vat', 'cost', 'waste', 'discounts')
      and (v_metric <> 'refunds' or e.src = 'refund') and (v_metric <> 'corrections' or (e.src = 'correction' and e.amount > 0))
      and (v_method is null or e.method = v_method) and (v_bank is null or (e.method = 'transfer' and coalesce(e.bank::text, 'none') = v_bank))
      and (v_staff is null or v_staff = case v_metric when 'discounts' then coalesce(d.given_by, e.staff) when 'refunds' then e.by when 'corrections' then e.by else e.staff end)
      and (v_hour is null or e.hour = v_hour) and (v_dow is null or extract(dow from e.day) = v_dow)
      and (v_customer is null or e.customer_id = v_customer)
    group by 1 having v_metric = 'corrections' or sum(case v_metric when 'vat' then e.vat when 'cost' then e.cost when 'waste' then e.waste when 'discounts' then e.discount when 'refunds' then -e.amount else e.amount end) <> 0
    union all
    select i.order_id, sum(i.revenue), null from app.report_items(p_tenant, v_a, v_b, p_truck) i where v_metric = 'product' and i.product_id = v_product group by 1 having sum(i.revenue) <> 0 or sum(i.qty) <> 0
    union all
    select o.id, o.total, null from public.orders o
    where v_metric in ('orders', 'cancelled', 'unpaid') and o.tenant_id = p_tenant and o.business_day between p_from and p_to and (p_truck is null or o.truck_id = p_truck)
      and (o.status = 'cancelled') = (v_metric = 'cancelled') and (v_metric <> 'unpaid' or o.payment_status = 'unpaid')
      and (v_staff is null or v_staff = case when v_metric = 'cancelled' then o.cancelled_by else o.created_by end)
      and (v_hour is null or extract(hour from o.created_at at time zone 'Asia/Riyadh') = v_hour) and (v_dow is null or extract(dow from o.business_day) = v_dow)
      and (v_customer is null or o.customer_id = v_customer)
    union all
    select k.order_id, o.total, k.minutes from app.kitchen_times(p_tenant, p_from, p_to, p_truck) k join public.orders o on o.tenant_id = p_tenant and o.id = k.order_id
    where v_metric = 'slow' and k.minutes is not null and (v_hour is null or k.hour = v_hour)
    union all
    select o.id, o.total, null from public.orders o
    where v_metric = 'no_invoice' and o.tenant_id = p_tenant and o.paid_at >= v_a and o.paid_at < v_b and o.vat_amount > 0 and (p_truck is null or o.truck_id = p_truck)
      and not exists (select 1 from public.invoices i where i.tenant_id = p_tenant and i.order_id = o.id)
  ),
  first as ( -- أول يوم لكل عميل، لفلتر جديد/راجع بس
    select q.customer_id, min(q.business_day) d from public.orders q
    where v_seg in ('new', 'returning') and q.tenant_id = p_tenant and q.customer_id is not null and q.status <> 'cancelled' and (p_truck is null or q.truck_id = p_truck) group by 1
  ),
  h as materialized (
    select hit.*, o.created_at from hit join public.orders o on o.tenant_id = p_tenant and o.id = hit.id left join first on first.customer_id = o.customer_id
    where v_seg is null or v_seg = case when o.customer_id is null then 'unknown' when first.d between p_from and p_to then 'new' else 'returning' end
  ),
  page as (select * from h order by h.minutes desc nulls last, h.created_at desc, h.id limit least(greatest(coalesce(p_limit, 50), 1), 5000) offset greatest(coalesce(p_offset, 0), 0))
  select jsonb_build_object('count', (select count(*) from h), 'total', (select coalesce(sum(amount), 0) from h),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'day', o.business_day, 'at', o.created_at, 'amount', p.amount, 'total', o.total, 'minutes', round(p.minutes, 1),
        'status', o.status, 'payment_status', o.payment_status, 'truck', t.name, 'staff', coalesce(m.display_name, 'غير محدد'), 'plate', o.plate, 'car', concat_ws(' · ', o.car_type, o.car_color),
        'methods', (select jsonb_agg(x.method) from (select y.method from public.payments y where y.tenant_id = p_tenant and y.order_id = o.id and y.kind <> 'refund' group by y.method having sum(y.amount) > 0 order by sum(y.amount) desc) x),
        'reason', coalesce(o.refund_reason, o.cancel_reason, d.reason), 'discount', o.discount_amount,
        'items', (select string_agg(i.qty || '× ' || i.name || coalesce(' (' || app.item_options(i.id) || ')', ''), '، ' order by i.id) from public.order_items i where i.tenant_id = p_tenant and i.order_id = o.id))
        order by p.minutes desc nulls last, p.created_at desc, p.id), '[]'::jsonb)
      from page p join public.orders o on o.tenant_id = p_tenant and o.id = p.id join public.trucks t on t.tenant_id = p_tenant and t.id = o.truck_id
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = o.created_by left join public.order_discounts d on d.tenant_id = p_tenant and d.order_id = o.id)) into r;
  return r;
end $$;

-- ---------- 12) أول شاشة ----------
-- الكاش اللي المفروض معاك دلوقتي، والتنبيهات اللي ما اتشافتش، وجملة من آخر 28 يوم، وبكرة
create or replace function public.owner_brief(p_tenant uuid, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb; v_today date; v_from date; v_dow int;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  v_today := app.business_day(p_tenant, now());
  v_from := v_today - 28;
  v_dow := extract(dow from v_today + 1);

  with g as materialized ( -- لحد إمبارح. pos: ترتيب الساعة من أول يوم العربة، عشان 11م–2ص تبقى ورا بعض
    select extract(dow from e.day)::int dow, e.day, e.hour, (e.hour - extract(hour from x.day_cutoff)::int + 24) % 24 pos, e.amount
    from app.report_events(p_tenant, app.day_start(p_tenant, v_from), app.day_start(p_tenant, v_today), p_truck) e, public.tenants x where x.id = p_tenant and e.amount <> 0
  ),
  tot as (select coalesce(sum(amount), 0) revenue, count(distinct day) days from g),
  win as ( -- أحسن 3 ساعات ورا بعض: في كل الأسبوع، وفي كل يوم
    select d.dow, p.pos, (select coalesce(sum(g.amount), 0) from g where g.pos between p.pos and p.pos + 2 and (d.dow is null or g.dow = d.dow)) s
    from (select null::int dow union all select generate_series(0, 6)) d, generate_series(0, 21) p(pos)
  ),
  best as (select distinct on (dow) dow, pos, s from win order by dow, s desc, pos),
  dr as (select * from app.drawers(p_tenant, 'infinity', p_truck)),
  al as (select count(*) filter (where a.severity = 'bad') bad, count(*) total from public.alerts a
         where a.tenant_id = p_tenant and a.seen_at is null and a.resolved_at is null and (p_truck is null or a.truck_id is null or a.truck_id = p_truck)),
  tm as (select count(distinct day) n, coalesce(sum(amount), 0) s from g where dow = v_dow),
  tp as (
    select i.name, sum(i.qty) q from public.orders o join public.order_items i on i.tenant_id = p_tenant and i.order_id = o.id
    where o.tenant_id = p_tenant and o.business_day in (v_today + 1 - 7, v_today + 1 - 14, v_today + 1 - 21, v_today + 1 - 28) and o.status <> 'cancelled' and (p_truck is null or o.truck_id = p_truck)
    group by 1 order by 2 desc, 1 limit 1
  )
  select jsonb_build_object('today', v_today,
    'cash', (select coalesce(sum(cash), 0) from dr), 'open_shifts', (select count(*) from dr where is_open), 'has_shifts', exists (select 1 from dr),
    'alerts_bad', al.bad, 'alerts', al.total,
    'insight', case when tot.days >= 7 and tot.revenue > 0 then (
      -- يوم معيّن لو لوحده 20% وفوق من كل المبيعات، وإلا أقوى 3 ساعات في الأسبوع
      select jsonb_build_object('dow', b.dow, 'hour', (b.pos + extract(hour from x.day_cutoff)::int) % 24, 'pct', round(b.s * 100 / tot.revenue))
      from best b, public.tenants x where x.id = p_tenant and b.s > 0 and (b.dow is null or b.s >= 0.2 * tot.revenue) order by b.dow is null, b.s desc limit 1) end,
    'tomorrow', case when tm.n >= 2 then jsonb_build_object('dow', v_dow, 'avg', round(tm.s / tm.n, 2), 'weeks', tm.n,
      'hour', (select (b.pos + extract(hour from x.day_cutoff)::int) % 24 from best b, public.tenants x where x.id = p_tenant and b.dow = v_dow),
      'product', (select tp.name from tp), 'qty', (select ceil(tp.q::numeric / tm.n) from tp)) end) into r
  from tot, al, tm;
  return r;
end $$;

-- ملخص اليوم: بيظهر بعد ما آخر وردية تتقفل، ويختفي لما وردية جديدة تبدأ
create or replace function public.daily_summary(p_tenant uuid)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare v_last public.shifts; v_day date; v_before numeric; n jsonb; v_a timestamptz; v_b timestamptz;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.shifts s where s.tenant_id = p_tenant and s.closed_at is null) then return null; end if;
  select * into v_last from public.shifts s where s.tenant_id = p_tenant and s.closed_at > now() - interval '36 hours' order by s.closed_at desc limit 1;
  if not found then return null; end if;
  v_day := app.business_day(p_tenant, v_last.opened_at);
  v_a := app.day_start(p_tenant, v_day);
  v_b := app.day_start(p_tenant, v_day + 1);
  n := app.report_totals(p_tenant, v_day, v_day, null);
  v_before := (app.report_totals(p_tenant, v_day - 7, v_day - 7, null) ->> 'net')::numeric;
  return n || jsonb_build_object('day', v_day, 'closed_at', v_last.closed_at,
    'previous_net', v_before, 'change', (n ->> 'net')::numeric - v_before,
    -- الورديات اللي بدأت اليوم ده، حتى لو اتقفلت بعد بداية اليوم الجديد
    'difference', (select coalesce(sum(s.difference), 0) from app.closed_shifts(p_tenant, v_a, 'infinity', null) s where s.opened_at >= v_a and s.opened_at < v_b),
    'handed', (select coalesce(sum(m.amount), 0) from public.cash_movements m join public.shifts s on s.tenant_id = p_tenant and s.id = m.shift_id
               where m.tenant_id = p_tenant and m.kind = 'handover' and s.opened_at >= v_a and s.opened_at < v_b),
    'drawer', (select coalesce(sum(d.cash), 0) from app.drawers(p_tenant, 'infinity', null) d),
    'top', (select jsonb_build_object('name', x.name, 'qty', x.q) from (select i.name, sum(i.qty) q from app.report_items(p_tenant, v_a, v_b, null) i group by 1 having sum(i.qty) > 0 order by 2 desc, 1 limit 1) x));
end $$;

-- ---------- 13) الصلاحيات ----------
revoke execute on function app.report_guard(uuid, date, date), app.report_events(uuid, timestamptz, timestamptz, uuid), app.report_items(uuid, timestamptz, timestamptz, uuid),
  app.report_totals(uuid, date, date, uuid, timestamptz), app.report_side(uuid, date, date, uuid, timestamptz), app.report_net(jsonb, jsonb), app.drawers(uuid, timestamptz, uuid), app.closed_shifts(uuid, timestamptz, timestamptz, uuid),
  app.break_even(uuid, uuid), app.kitchen_times(uuid, date, date, uuid) from public, anon, authenticated;
revoke execute on function public.cash_flow_report(uuid, date, date, uuid), public.staff_report(uuid, date, date, uuid), public.menu_report(uuid, date, date, uuid), public.heatmap_report(uuid, date, date, uuid),
  public.trucks_report(uuid, date, date), public.customers_report(uuid, date, date, uuid), public.kitchen_report(uuid, date, date, uuid), public.vat_report(uuid, date, date),
  public.report_orders(uuid, date, date, uuid, jsonb, int, int), public.owner_brief(uuid, uuid), public.daily_summary(uuid) from public, anon;
grant execute on function public.cash_flow_report(uuid, date, date, uuid), public.staff_report(uuid, date, date, uuid), public.menu_report(uuid, date, date, uuid), public.heatmap_report(uuid, date, date, uuid),
  public.trucks_report(uuid, date, date), public.customers_report(uuid, date, date, uuid), public.kitchen_report(uuid, date, date, uuid), public.vat_report(uuid, date, date),
  public.report_orders(uuid, date, date, uuid, jsonb, int, int), public.owner_brief(uuid, uuid), public.daily_summary(uuid) to authenticated;
