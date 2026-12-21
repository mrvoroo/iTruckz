-- =====================================================================
-- iTruckz — الأسبوع 5 (الجزء التاني): الوردية، المصاريف، الأرباح، سجل العمليات، الفاتورة المبسّطة
-- =====================================================================

-- ---------- 1) تقفيل الوردية ----------
-- الكاش المفروض = الفكّة أول الوردية + الكاش اللي اتدفع فيها − الكاش اللي اترجّع فيها لطلبات اتدفعت قبلها
alter table public.shifts
  add column opening_cash numeric(12, 2) not null default 0 check (opening_cash >= 0),
  add column closed_by uuid references auth.users (id),
  add column summary jsonb;
create unique index shifts_one_open on public.shifts (tenant_id, truck_id) where closed_at is null;
create index shifts_recent_idx on public.shifts (tenant_id, truck_id, opened_at desc);

-- الفتح والتقفيل من الدوال بس، عشان الكاش المفروض يتحسب على السيرفر
drop policy "staff open" on public.shifts;
drop policy "staff close" on public.shifts;
revoke insert, update, delete on public.shifts from authenticated;

create or replace function app.shift_numbers(s public.shifts, p_until timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with paid as (
    select o.payment_method, o.total from public.orders o
    where o.tenant_id = s.tenant_id and o.truck_id = s.truck_id and o.payment_status = 'paid'
      and o.paid_at >= s.opened_at and o.paid_at <= p_until
  )
  select jsonb_build_object(
    'cash', coalesce((select sum(total) from paid where payment_method = 'cash'), 0),
    'card', coalesce((select sum(total) from paid where payment_method = 'card'), 0),
    'transfer', coalesce((select sum(total) from paid where payment_method = 'transfer'), 0),
    'paid_count', (select count(*) from paid),
    'cash_refunds', coalesce((
      select sum(o.total) from public.orders o
      where o.tenant_id = s.tenant_id and o.truck_id = s.truck_id and o.payment_status::text = 'refunded' and o.payment_method = 'cash'
        and o.cancelled_at >= s.opened_at and o.cancelled_at <= p_until and o.paid_at < s.opened_at), 0),
    'unpaid_count', (
      select count(*) from public.orders o
      where o.tenant_id = s.tenant_id and o.truck_id = s.truck_id and o.payment_status = 'unpaid' and o.status <> 'cancelled'
        and o.created_at >= s.opened_at and o.created_at <= p_until),
    'unpaid_total', coalesce((
      select sum(o.total) from public.orders o
      where o.tenant_id = s.tenant_id and o.truck_id = s.truck_id and o.payment_status = 'unpaid' and o.status <> 'cancelled'
        and o.created_at >= s.opened_at and o.created_at <= p_until), 0)
  )
$$;
revoke execute on function app.shift_numbers(public.shifts, timestamptz) from public;

create or replace function app.can_run_shift(t uuid, truck uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.my_role(t) in ('owner', 'admin', 'runner'), false) and app.can_see_truck(t, truck)
$$;

create or replace function public.open_shift(p_tenant uuid, p_truck uuid, p_opening numeric) returns public.shifts
language plpgsql security definer set search_path = '' as $$
declare v public.shifts;
begin
  if not app.can_run_shift(p_tenant, p_truck) then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(p_opening, 0) < 0 or p_opening > 1000000 then raise exception 'invalid_amount'; end if;
  select * into v from public.shifts s where s.tenant_id = p_tenant and s.truck_id = p_truck and s.closed_at is null;
  if found then return v; end if; -- مفتوحة خلاص
  insert into public.shifts (tenant_id, truck_id, opened_by, opening_cash)
  values (p_tenant, p_truck, auth.uid(), coalesce(p_opening, 0)) returning * into v;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, auth.uid(), 'open', 'shift', v.id::text, jsonb_build_object('opening_cash', v.opening_cash, 'truck_id', p_truck));
  return v;
end $$;

-- أرقام الوردية لحد دلوقتي (قبل التقفيل)
create or replace function public.shift_summary(p_shift uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.shifts; n jsonb;
begin
  select * into s from public.shifts x where x.id = p_shift;
  if not found or not app.can_see_truck(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.closed_at is not null then return s.summary; end if;
  n := app.shift_numbers(s, now());
  return n || jsonb_build_object('opening_cash', s.opening_cash,
    'expected_cash', s.opening_cash + (n ->> 'cash')::numeric - (n ->> 'cash_refunds')::numeric);
end $$;

create or replace function public.close_shift(p_shift uuid, p_counted numeric, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.shifts; n jsonb; v_expected numeric(12, 2); v_sum jsonb;
begin
  select * into s from public.shifts x where x.id = p_shift for update;
  if not found or not app.can_run_shift(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.closed_at is not null then raise exception 'shift_closed'; end if;
  if p_counted is null or p_counted < 0 or p_counted > 1000000 then raise exception 'invalid_amount'; end if;
  n := app.shift_numbers(s, now());
  v_expected := s.opening_cash + (n ->> 'cash')::numeric - (n ->> 'cash_refunds')::numeric;
  v_sum := n || jsonb_build_object('opening_cash', s.opening_cash, 'expected_cash', v_expected,
                                   'counted_cash', p_counted, 'difference', p_counted - v_expected);
  update public.shifts set closed_at = now(), closed_by = auth.uid(), expected_cash = v_expected, counted_cash = p_counted,
    note = nullif(trim(coalesce(p_note, '')), ''), summary = v_sum
  where id = p_shift;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (s.tenant_id, auth.uid(), 'close', 'shift', s.id::text, v_sum);
  return v_sum;
end $$;

revoke execute on function public.open_shift(uuid, uuid, numeric), public.shift_summary(uuid), public.close_shift(uuid, numeric, text) from public, anon;
grant execute on function public.open_shift(uuid, uuid, numeric), public.shift_summary(uuid), public.close_shift(uuid, numeric, text) to authenticated;

-- ---------- 2) سجل العمليات لكل تعديل ----------
create trigger expenses_audit after insert or update or delete on public.expenses for each row execute function app.audit_row();
create trigger categories_audit after insert or update or delete on public.categories for each row execute function app.audit_row();
create trigger trucks_audit after insert or update or delete on public.trucks for each row execute function app.audit_row();
create trigger bank_accounts_audit after insert or update or delete on public.bank_accounts for each row execute function app.audit_row();

-- ---------- 3) لوحة الأرباح ----------
-- الإيراد = كل اللي اتدفع (حتى لو اتلغى والفلوس ما رجعتش) · التكلفة = تكلفة اللي اتباع فعلاً وقت البيع
-- الضريبة: لو العربة مسجلة ضريبياً، الأسعار شاملة 15% فبنطلعها من الإيراد
create index if not exists expenses_day_idx on public.expenses (tenant_id, spent_on);
create index if not exists orders_day_idx on public.orders (tenant_id, business_day);

create or replace function public.profit_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare r jsonb; v_vat boolean;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 370 then raise exception 'invalid_range'; end if;
  select t.vat_number is not null into v_vat from public.tenants t where t.id = p_tenant;

  with o as (
    select * from public.orders x
    where x.tenant_id = p_tenant and x.business_day between p_from and p_to and (p_truck is null or x.truck_id = p_truck)
  ),
  paid as (select * from o where payment_status = 'paid'),
  sold as (select * from paid where status <> 'cancelled'),
  ex as (
    select * from public.expenses e
    where e.tenant_id = p_tenant and e.spent_on between p_from and p_to and (p_truck is null or e.truck_id = p_truck)
  )
  select jsonb_build_object(
    'revenue', coalesce((select sum(total) from paid), 0),
    'vat', case when v_vat then round(coalesce((select sum(total) from paid), 0) * 15 / 115, 2) else 0 end,
    'cost', coalesce((select sum(cost_total) from sold), 0),
    'expenses', coalesce((select sum(amount) from ex), 0),
    'orders', (select count(*) from o where status <> 'cancelled'),
    'cancelled', (select count(*) from o where status = 'cancelled'),
    'unpaid', coalesce((select sum(total) from o where payment_status = 'unpaid' and status <> 'cancelled'), 0),
    'by_method', (select coalesce(jsonb_object_agg(payment_method, s), '{}'::jsonb) from (select payment_method, sum(total) s from paid group by 1) x),
    'transfers', (
      select coalesce(jsonb_agg(jsonb_build_object('label', coalesce(b.label, 'بدون حساب'), 'total', x.s, 'count', x.c) order by x.s desc), '[]'::jsonb)
      from (select bank_account_id, sum(total) s, count(*) c from paid where payment_method = 'transfer' group by 1) x
      left join public.bank_accounts b on b.id = x.bank_account_id),
    'top_products', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.revenue desc), '[]'::jsonb) from (
        select i.name, sum(i.qty) qty, sum(i.qty * i.unit_price) revenue, sum(i.qty * (i.unit_price - i.unit_cost)) profit
        from public.order_items i join sold s on s.id = i.order_id
        where i.tenant_id = p_tenant group by i.name order by 3 desc limit 8) t),
    'hours', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'orders', c) order by h), '[]'::jsonb)
      from (select extract(hour from created_at at time zone 'Asia/Riyadh')::int h, count(*) c from o where status <> 'cancelled' group by 1) x),
    'staff', (
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(m.display_name, '—'), 'orders', x.c, 'sales', x.s) order by x.s desc), '[]'::jsonb)
      from (select created_by, count(*) c, coalesce(sum(total) filter (where payment_status = 'paid'), 0) s from o where status <> 'cancelled' group by 1) x
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = x.created_by),
    'customers', (
      select coalesce(jsonb_agg(jsonb_build_object('plate', c.plate, 'car', concat_ws(' · ', c.car_type, c.car_color), 'orders', x.n, 'paid', x.s) order by x.s desc), '[]'::jsonb)
      from (select customer_id, count(*) n, sum(total) s from sold where customer_id is not null group by 1 order by 3 desc limit 5) x
      join public.customers c on c.id = x.customer_id),
    'expenses_by', (select coalesce(jsonb_object_agg(category, s), '{}'::jsonb) from (select category, sum(amount) s from ex group by 1) x),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d, 'revenue', coalesce(s, 0)) order by d), '[]'::jsonb)
      from (select g::date d, (select sum(total) from paid where business_day = g::date) s from generate_series(p_from, p_to, interval '1 day') g) x)
  ) into r;
  return r;
end $$;
revoke execute on function public.profit_report(uuid, date, date, uuid) from public, anon;
grant execute on function public.profit_report(uuid, date, date, uuid) to authenticated;

-- ---------- 4) الفاتورة المبسّطة (المرحلة الأولى من الفوترة الإلكترونية) ----------
-- الرقم الضريبي: 15 رقم يبدأ وينتهي بـ 3
alter table public.tenants add constraint tenants_vat_format check (vat_number is null or vat_number ~ '^3[0-9]{13}3$');

alter table public.invoices
  add column seller_name text,
  add column vat_number text,
  add column total numeric(12, 2),
  add column vat numeric(12, 2);
create unique index invoices_order_uniq on public.invoices (tenant_id, order_id);

create table public.invoice_counters (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  last_number bigint not null default 0
);
alter table public.invoice_counters enable row level security;
revoke all on public.invoice_counters from authenticated, anon;

-- رمز QR بصيغة هيئة الزكاة (TLV): 1 اسم البائع · 2 الرقم الضريبي · 3 الوقت · 4 الإجمالي شامل الضريبة · 5 الضريبة
create or replace function app.zatca_tlv(p_seller text, p_vat text, p_ts timestamptz, p_total numeric, p_vat_amount numeric) returns text
language plpgsql stable set search_path = '' as $$
declare v bytea := ''::bytea; f text[]; b bytea;
begin
  f := array[p_seller, p_vat, to_char(p_ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
             to_char(p_total, 'FM9999999990.00'), to_char(p_vat_amount, 'FM9999999990.00')];
  for i in 1..5 loop
    b := convert_to(coalesce(f[i], ''), 'UTF8');
    if length(b) > 255 then raise exception 'tlv_too_long'; end if;
    v := v || set_byte('\x00'::bytea, 0, i) || set_byte('\x00'::bytea, 0, length(b)) || b;
  end loop;
  return replace(encode(v, 'base64'), E'\n', '');
end $$;

-- إصدار فاتورة لطلب مدفوع (مرة وحدة: لو اتطلبت تاني ترجع نفس الفاتورة)
create or replace function public.issue_invoice(p_order uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare o public.orders; t public.tenants; v public.invoices; v_num bigint; v_vat numeric(12, 2); v_at timestamptz;
begin
  select * into o from public.orders x where x.id = p_order;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v from public.invoices i where i.tenant_id = o.tenant_id and i.order_id = o.id;
  if found then return v; end if;
  if o.payment_status <> 'paid' then raise exception 'invoice_requires_payment'; end if;

  select * into t from public.tenants x where x.id = o.tenant_id;
  insert into public.invoice_counters (tenant_id, last_number) values (o.tenant_id, 1)
  on conflict (tenant_id) do update set last_number = public.invoice_counters.last_number + 1
  returning last_number into v_num;

  v_at := coalesce(o.paid_at, now());
  v_vat := case when t.vat_number is not null then round(o.total * 15 / 115, 2) else 0 end;
  insert into public.invoices (tenant_id, order_id, number, issued_at, seller_name, vat_number, total, vat, qr_tlv)
  values (o.tenant_id, o.id, v_num, v_at, t.name, t.vat_number, o.total, v_vat,
          case when t.vat_number is not null then app.zatca_tlv(t.name, t.vat_number, v_at, o.total, v_vat) end)
  returning * into v;
  return v;
end $$;
revoke execute on function public.issue_invoice(uuid) from public, anon;
grant execute on function public.issue_invoice(uuid) to authenticated;
