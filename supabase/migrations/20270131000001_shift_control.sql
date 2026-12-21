-- =====================================================================
-- iTruckz — المرحلة 2: الوردية ومنع السرقة
-- مفيش كاش من غير وردية، العدّ قبل الرقم، كل حركة درج ليها سطر، وكل حاجة غريبة بتطلع تنبيه للمالك.
-- =====================================================================

-- ---------- 1) الجداول ----------
create type app.cash_movement_kind as enum ('in', 'expense', 'handover');

alter table public.shifts add column opening_gap numeric(12, 2); -- الفكّة − (آخر عدّ − اللي اتسلّم بعده). null = أول وردية
alter table public.orders
  add column device_id uuid,
  add column device_seq bigint,
  add column refunded_at timestamptz,
  add column refunded_by uuid references auth.users (id),
  add column refund_reason text;
create index orders_device_idx on public.orders (tenant_id, device_id, device_seq) where device_seq is not null;
create index orders_refunded_at_idx on public.orders (tenant_id, refunded_at) where refunded_at is not null;
create index orders_cancelled_by_idx on public.orders (tenant_id, cancelled_by, cancelled_at) where cancelled_at is not null;

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  shift_id uuid not null,
  kind app.cash_movement_kind not null,
  amount numeric(12, 2) not null check (amount <> 0 and amount <> 'NaN'),
  category app.expense_category,
  note text,
  by uuid not null references auth.users (id),
  received_by uuid references auth.users (id),
  expense_id uuid,                                  -- صف المصاريف اللي اتعمل معاه (من غير FK: التراجع بيمسحه والسطر ده بيفضل)
  after_close boolean not null default false,       -- تسليم بعد العدّ: ما يغيّرش الوردية المقفولة
  reverses uuid unique references public.cash_movements (id),
  at timestamptz not null default clock_timestamp(),
  check ((reverses is null and amount > 0) or (reverses is not null and amount < 0)),
  check ((kind = 'expense') = (category is not null)),
  check ((kind = 'handover') = (received_by is not null)),
  check (not after_close or kind = 'handover'),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id),
  foreign key (tenant_id, shift_id) references public.shifts (tenant_id, id)
);
create index cash_movements_shift_idx on public.cash_movements (tenant_id, shift_id);
create index cash_movements_expense_idx on public.cash_movements (expense_id) where expense_id is not null;

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid,
  kind text not null,
  severity text not null check (severity in ('bad', 'warn')),
  actor uuid,
  data jsonb not null default '{}',
  key text not null,                                -- نفس الحالة = تنبيه واحد
  at timestamptz not null default now(),
  seen_at timestamptz,
  seen_by uuid,
  resolved_at timestamptz,                          -- اتحل لوحده (الطلب الناقص وصل)
  unique (tenant_id, key),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id)
);
create index alerts_recent_idx on public.alerts (tenant_id, at desc);

create table public.alert_rules (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  blind_count boolean not null default true,
  shortage_limit numeric(8, 2) not null default 10 check (shortage_limit between 0 and 10000),
  repeat_count int not null default 3 check (repeat_count between 2 and 50),
  repeat_window int not null default 10 check (repeat_window between 2 and 50),
  cancel_pct numeric(5, 2) not null default 5 check (cancel_pct between 0 and 100),
  cancel_min int not null default 3 check (cancel_min between 1 and 100),
  unpaid_minutes int not null default 30 check (unpaid_minutes between 5 and 1440),
  open_hours int not null default 16 check (open_hours between 1 and 168),
  expense_limit numeric(8, 2) not null default 100 check (expense_limit between 0 and 10000), -- مصاريف المندوب من الدرج في الوردية
  check (repeat_count <= repeat_window)
);

create table public.rejected_orders (
  id uuid primary key,                              -- نفس رقم الطلب على الجهاز
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  payload jsonb not null,
  reason text not null,
  total numeric(12, 2),                             -- اللي الموظف شافه
  device_id uuid,
  device_seq bigint,
  by uuid not null references auth.users (id),
  at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references auth.users (id),
  close_note text,
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id)
);
create index rejected_open_idx on public.rejected_orders (tenant_id, at desc);
create index rejected_device_idx on public.rejected_orders (tenant_id, device_id, device_seq) where device_seq is not null;

alter table public.cash_movements enable row level security;
alter table public.alerts enable row level security;
alter table public.alert_rules enable row level security;
alter table public.rejected_orders enable row level security;
revoke all on public.cash_movements, public.alerts, public.alert_rules, public.rejected_orders from public, anon, authenticated, service_role;
grant select on public.cash_movements, public.alerts, public.alert_rules, public.rejected_orders to authenticated, service_role;
create policy "shift staff read" on public.cash_movements for select using (app.can_run_shift(tenant_id, truck_id));
create policy "managers read" on public.alerts for select using (app.is_manager(tenant_id));
create policy "managers read" on public.alert_rules for select using (app.is_manager(tenant_id));
create policy "managers read" on public.rejected_orders for select using (app.is_manager(tenant_id));

create or replace function app.cash_movements_immutable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.tenants t where t.id = old.tenant_id) then return old; end if;
  raise exception 'cash_movements_immutable' using errcode = '42501';
end $$;
create trigger cash_movements_no_change before update or delete on public.cash_movements for each row execute function app.cash_movements_immutable();
create trigger cash_movements_no_truncate before truncate on public.cash_movements for each statement execute function app.cash_movements_immutable();

-- مصروف طلع من الدرج: ما يتعدّلش ولا يتمسح من شاشة المصاريف، وإلا الدرج والمصاريف يختلفوا
create or replace function app.expense_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tenants t where t.id = old.tenant_id)
     and exists (select 1 from public.cash_movements m where m.expense_id = old.id and m.reverses is null
                 and not exists (select 1 from public.cash_movements r where r.reverses = m.id)) then
    raise exception 'expense_locked' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger expenses_guard before update or delete on public.expenses for each row execute function app.expense_guard();

-- ---------- 2) التكلفة وبيانات العملاء ----------
-- كل الأعمدة تتقري ما عدا دول. أي عمود جديد لازم يتضاف له grant بالاسم
do $$
declare r record;
begin
  for r in select * from (values ('products', array['cost']), ('orders', array['cost_total', 'phone']), ('order_items', array['unit_cost']), ('customers', array['phone'])) x(tbl, hidden) loop
    execute format('revoke select on public.%I from authenticated', r.tbl);
    execute (select format('grant select (%s) on public.%I to authenticated', string_agg(quote_ident(a.attname), ', '), r.tbl)
             from pg_attribute a where a.attrelid = format('public.%I', r.tbl)::regclass and a.attnum > 0 and not a.attisdropped and a.attname <> all (r.hidden));
  end loop;
end $$;

drop policy "members read" on public.customers;
create policy "sellers read" on public.customers for select using (app.my_role(tenant_id) in ('owner', 'admin', 'runner'));
-- المندوب يقدر يجمع الكاش من الدفتر فيعرف المفروض قبل العدّ: الدفتر للمدير بس
drop policy "truck read" on public.payments;
create policy "managers read" on public.payments for select using (app.is_manager(tenant_id));
drop policy "truck read" on public.shifts;
create policy "shift staff read" on public.shifts for select using (app.can_run_shift(tenant_id, truck_id));

create or replace function public.products_with_cost(p_tenant uuid)
returns table (id uuid, name text, price numeric, cost numeric, category_id uuid, has_sugar boolean, active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select p.id, p.name, p.price, p.cost, p.category_id, p.has_sugar, p.active from public.products p where p.tenant_id = p_tenant order by p.sort, p.name;
end $$;

-- الطلب اللي بيرجع من الدوال: من غير تكلفة لغير المدير، والجوال للمندوب في الطلب الشغال بس
create or replace function app.mask_order(o public.orders) returns public.orders
language plpgsql stable security definer set search_path = '' as $$
declare v_role app.member_role := app.my_role(o.tenant_id);
begin
  if v_role in ('owner', 'admin') then return o; end if;
  o.cost_total := null;
  if v_role is distinct from 'runner' or o.status in ('delivered', 'cancelled') then o.phone := null; end if;
  return o;
end $$;

-- جوال العميل كامل في الطلبات الشغالة بس: {رقم الطلب: الجوال}
create or replace function public.active_phones(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(app.my_role(p_tenant) not in ('owner', 'admin', 'runner'), true) then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_object_agg(o.id, x.phone), '{}'::jsonb)
    from public.orders o left join public.customers c on c.tenant_id = o.tenant_id and c.id = o.customer_id
    -- المندوب: الرقم اللي اتكتب في الطلب بس. من غير كده طلب وهمي على أي لوحة يطلّع جوال صاحبها
    cross join lateral (select case when app.is_manager(p_tenant) then coalesce(o.phone, c.phone) else o.phone end phone) x
    where o.tenant_id = p_tenant and o.status not in ('delivered', 'cancelled') and o.business_day >= app.business_day(p_tenant, now()) - 1
      and app.can_see_truck(p_tenant, o.truck_id) and x.phone is not null);
end $$;

-- العميل باللوحة. المندوب: آخر 3 أرقام من الجوال، وأصناف آخر طلب من عربته بس
create or replace function public.customer_lookup(p_tenant uuid, p_plate text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'plate', c.plate, 'car_type', c.car_type, 'car_color', c.car_color,
    'phone', case when app.is_manager(p_tenant) then c.phone end, 'phone_hint', right(c.phone, 3),
    'orders_count', c.orders_count, 'total_paid', c.total_paid, 'last_order_at', c.last_order_at,
    'last_items', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.name, 'qty', i.qty, 'sugar', i.sugar, 'note', i.note) order by i.name)
      from public.order_items i
      where i.tenant_id = p_tenant and i.product_id is not null and i.order_id = (
        select o.id from public.orders o
        where o.tenant_id = p_tenant and o.customer_id = c.id and o.status <> 'cancelled' and app.can_see_truck(p_tenant, o.truck_id)
        order by o.created_at desc limit 1)
    ), '[]'::jsonb))
  from public.customers c
  where c.tenant_id = p_tenant and c.plate = app.normalize_plate(p_plate) and app.my_role(p_tenant) in ('owner', 'admin', 'runner')
$$;

-- النسخة دي بتتخزن على جهاز العربة، فمن غير جوالات لأي حد
create or replace function public.customers_snapshot(p_tenant uuid, p_limit int default 300)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.last_order_at desc nulls last), '[]'::jsonb) from (
    select c.id, c.plate, c.car_type, c.car_color, null::text as phone, right(c.phone, 3) as phone_hint, c.orders_count, c.total_paid, c.last_order_at,
      coalesce((
        select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.name, 'qty', i.qty, 'sugar', i.sugar, 'note', i.note) order by i.name)
        from public.order_items i
        where i.tenant_id = p_tenant and i.product_id is not null and i.order_id = (
          select o.id from public.orders o
          where o.tenant_id = p_tenant and o.customer_id = c.id and o.status <> 'cancelled' and app.can_see_truck(p_tenant, o.truck_id)
          order by o.created_at desc, o.device_created_at desc nulls last limit 1)
      ), '[]'::jsonb) as last_items
    from public.customers c
    where c.tenant_id = p_tenant and c.plate is not null and app.my_role(p_tenant) in ('owner', 'admin', 'runner')
    order by c.last_order_at desc nulls last
    limit least(greatest(coalesce(p_limit, 300), 1), 1000)
  ) x
$$;

-- ---------- 3) التنبيهات ----------
create or replace function app.alert_rules_of(t uuid) returns public.alert_rules
language plpgsql stable security definer set search_path = '' as $$
declare r public.alert_rules;
begin
  select * into r from public.alert_rules x where x.tenant_id = t;
  if not found then r := row(t, true, 10, 3, 10, 5, 3, 30, 16, 100)::public.alert_rules; end if;
  return r;
end $$;

-- p_refresh = false: لو التنبيه موجود سيبه زي ما هو
create or replace function app.raise_alert(p_tenant uuid, p_truck uuid, p_kind text, p_severity text, p_actor uuid, p_key text, p_data jsonb, p_refresh boolean default true)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.alerts (tenant_id, truck_id, kind, severity, actor, key, data) values (p_tenant, p_truck, p_kind, p_severity, p_actor, p_key, p_data)
  on conflict (tenant_id, key) do update set data = excluded.data where p_refresh and public.alerts.data <> excluded.data
$$;

-- أحداث الطلب اللي بتتسجل في audit_log وتهم المالك
create or replace function app.alert_from_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o record; v_kind text; v_sev text := 'warn';
begin
  v_kind := case
    when new.action in ('no_shift', 'late_cash', 'outside_shift', 'late_upload', 'old_price', 'price_mismatch', 'refund') then new.action
    when new.action = 'payment_method' then 'method_change'
    when new.action = 'cancel' and new.data -> 'from' ->> 'status' in ('preparing', 'ready') then 'cancel_after_prep'
    when new.action = 'cancel' and (new.data ->> 'refunded')::boolean then 'refund' end;
  if v_kind is null then return new; end if;
  if v_kind in ('no_shift', 'price_mismatch', 'method_change', 'cancel_after_prep') then v_sev := 'bad'; end if;
  select x.truck_id, x.number, x.total into o from public.orders x where x.id = new.entity_id::uuid;
  perform app.raise_alert(new.tenant_id, o.truck_id, v_kind, v_sev, new.actor, 'audit:' || new.id,
    new.data || jsonb_build_object('order_id', new.entity_id, 'number', o.number, 'total', o.total));
  return new;
end $$;
create trigger audit_log_alerts after insert on public.audit_log for each row when (new.entity = 'order') execute function app.alert_from_audit();

-- اللي محتاج وقت يعدّي. بيحسب من التاريخ نفسه، فاللي حصل واتصلّح قبل ما المالك يفتح بيبان برضه
create or replace function app.scan(p_tenant uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r public.alert_rules := app.alert_rules_of(p_tenant); x record;
begin
  for x in
    select o.id, o.truck_id, o.number, o.total, o.created_by from public.orders o
    where o.tenant_id = p_tenant and o.created_at > now() - interval '8 days' and o.ready_at is not null and o.total > 0
      and coalesce(o.paid_at, o.cancelled_at, now()) - o.ready_at > make_interval(mins => r.unpaid_minutes) order by o.id
  loop
    perform app.raise_alert(p_tenant, x.truck_id, 'ready_unpaid', 'warn', x.created_by, 'unpaid:' || x.id, jsonb_build_object('order_id', x.id, 'number', x.number, 'total', x.total));
  end loop;

  for x in
    select s.id, s.truck_id, s.opened_by, s.opened_at from public.shifts s
    where s.tenant_id = p_tenant and (s.closed_at is null or s.closed_at > now() - interval '8 days')
      and coalesce(s.closed_at, now()) - s.opened_at > make_interval(hours => r.open_hours) order by s.id
  loop
    perform app.raise_alert(p_tenant, x.truck_id, 'shift_open_long', 'warn', x.opened_by, 'open:' || x.id, jsonb_build_object('shift_id', x.id, 'opened_at', x.opened_at));
  end loop;

  -- أرقام ناقصة من جهاز: اللي بعدها وصل من أكتر من ساعة. المرفوض محسوب إنه وصل
  for x in
    with d as (
      select o.device_id, o.device_seq, o.created_at, o.truck_id, o.created_by, o.number from public.orders o
      where o.tenant_id = p_tenant and o.device_seq is not null and o.created_at > now() - interval '8 days'
      union all
      select j.device_id, j.device_seq, j.at, j.truck_id, j.by, null from public.rejected_orders j
      where j.tenant_id = p_tenant and j.device_seq is not null and j.at > now() - interval '8 days'
    ), w as (select d.*, lag(d.device_seq) over (partition by d.device_id order by d.device_seq, d.created_at) prev from d)
    select w.*, coalesce(w.prev, greatest(
        (select max(o.device_seq) from public.orders o where o.tenant_id = p_tenant and o.device_id = w.device_id and o.device_seq < w.device_seq),
        (select max(j.device_seq) from public.rejected_orders j where j.tenant_id = p_tenant and j.device_id = w.device_id and j.device_seq < w.device_seq)), 0) last_seq
    from w where w.created_at < now() - interval '1 hour' order by w.device_id, w.device_seq
  loop
    if x.device_seq > x.last_seq + 1 then
      perform app.raise_alert(p_tenant, x.truck_id, 'device_gap', 'bad', x.created_by, format('gap:%s:%s', x.device_id, x.last_seq + 1),
        jsonb_build_object('device_id', x.device_id, 'from', x.last_seq + 1, 'to', x.device_seq - 1, 'count', x.device_seq - x.last_seq - 1, 'next_number', x.number), false);
    end if;
  end loop;
  update public.alerts a set resolved_at = now()
  where a.tenant_id = p_tenant and a.kind = 'device_gap' and a.resolved_at is null
    and (a.data ->> 'count')::bigint = (
      select count(distinct z.n) from (
        select o.device_seq n from public.orders o where o.tenant_id = p_tenant and o.device_id = (a.data ->> 'device_id')::uuid
        union all select j.device_seq from public.rejected_orders j where j.tenant_id = p_tenant and j.device_id = (a.data ->> 'device_id')::uuid) z
      where z.n between (a.data ->> 'from')::bigint and (a.data ->> 'to')::bigint);
end $$;

create or replace function public.scan_alerts(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform app.scan(p_tenant);
end $$;

-- «شفته»: المالك بس، عشان الأدمن ما يخبّيش تنبيه عن نفسه. p_ids = null ← كلهم
create or replace function public.see_alerts(p_tenant uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_owner(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.alerts set seen_at = now(), seen_by = auth.uid() where tenant_id = p_tenant and seen_at is null and (p_ids is null or id = any (p_ids));
end $$;

create or replace function public.set_alert_rules(p_tenant uuid, p_rules jsonb) returns public.alert_rules
language plpgsql security definer set search_path = '' as $$
declare v_old public.alert_rules; v_new public.alert_rules;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.alert_rules (tenant_id) values (p_tenant) on conflict do nothing;
  select * into v_old from public.alert_rules x where x.tenant_id = p_tenant for update;
  begin
    v_new := jsonb_populate_record(v_old, p_rules - 'tenant_id');
    update public.alert_rules x set blind_count = v_new.blind_count, shortage_limit = v_new.shortage_limit, repeat_count = v_new.repeat_count, repeat_window = v_new.repeat_window,
      cancel_pct = v_new.cancel_pct, cancel_min = v_new.cancel_min, unpaid_minutes = v_new.unpaid_minutes, open_hours = v_new.open_hours, expense_limit = v_new.expense_limit
    where x.tenant_id = p_tenant returning * into v_new;
  exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid_rule';
  end;
  if to_jsonb(v_new) <> to_jsonb(v_old) then
    insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
    values (p_tenant, auth.uid(), 'update', 'rules', p_tenant::text, jsonb_build_object('old', to_jsonb(v_old), 'new', to_jsonb(v_new)));
    perform app.raise_alert(p_tenant, null, 'rules_changed', 'warn', auth.uid(), 'rules:' || gen_random_uuid(), jsonb_build_object('old', to_jsonb(v_old), 'new', to_jsonb(v_new)));
  end if;
  return v_new;
end $$;

-- ---------- 4) الوردية ----------
-- الوردية المفتوحة لحركة كاش دلوقتي. for share: لو بتتقفل في نفس اللحظة نستنى، ولو اتقفلت ← shift_required
create or replace function app.cash_shift(p_tenant uuid, p_truck uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v uuid;
begin
  select s.id into v from public.shifts s where s.tenant_id = p_tenant and s.truck_id = p_truck and s.closed_at is null for share;
  if v is null then raise exception 'shift_required'; end if;
  return v;
end $$;

create or replace function app.shift_numbers(s public.shifts, p_until timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with p as (select * from public.payments x where x.tenant_id = s.tenant_id and x.shift_id = s.id),
  u as (
    select o.total from public.orders o
    where o.tenant_id = s.tenant_id and o.truck_id = s.truck_id and o.payment_status = 'unpaid' and o.status <> 'cancelled'
      and o.created_at >= s.opened_at and o.created_at <= p_until),
  m as (
    select coalesce(sum(amount) filter (where kind = 'in'), 0) cash_in,
           coalesce(sum(amount) filter (where kind = 'expense'), 0) cash_expenses,
           coalesce(sum(amount) filter (where kind = 'handover'), 0) handovers
    from public.cash_movements x where x.tenant_id = s.tenant_id and x.shift_id = s.id and not x.after_close),
  n as (
    select coalesce(sum(amount) filter (where method = 'cash' and kind = 'sale'), 0) cash,
           coalesce(-sum(amount) filter (where method = 'cash' and kind = 'refund'), 0) cash_refunds,
           coalesce(sum(amount) filter (where method = 'cash' and kind = 'correction'), 0) cash_corrections,
           coalesce(sum(amount) filter (where method = 'card'), 0) card,
           coalesce(sum(amount) filter (where method = 'transfer'), 0) transfer,
           count(distinct order_id) filter (where kind = 'sale') paid_count
    from p)
  select to_jsonb(n) || to_jsonb(m) || jsonb_build_object('opening_cash', s.opening_cash,
    'expected_cash', s.opening_cash + n.cash - n.cash_refunds + n.cash_corrections + m.cash_in - m.cash_expenses - m.handovers,
    'unpaid_count', (select count(*) from u), 'unpaid_total', coalesce((select sum(total) from u), 0))
  from n, m
$$;

create or replace function public.open_shift(p_tenant uuid, p_truck uuid, p_opening numeric) returns public.shifts
language plpgsql security definer set search_path = '' as $$
declare v public.shifts; v_last public.shifts; v_left numeric(12, 2); v_gap numeric(12, 2);
begin
  if not app.can_run_shift(p_tenant, p_truck) then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(p_opening, 0) < 0 or p_opening > 1000000 then raise exception 'invalid_amount'; end if;
  -- فتح واحد في المرة للعربة، قبل ما نقرا آخر وردية: من غيره فتح مستني وقت التقفيل يقارن بوردية أقدم والفرق يضيع
  perform 1 from public.trucks x where x.tenant_id = p_tenant and x.id = p_truck for no key update;
  select * into v from public.shifts s where s.tenant_id = p_tenant and s.truck_id = p_truck and s.closed_at is null;
  if found then
    -- نفس الشخص داس مرتين (أو الرد ضاع): نفس الوردية. غير كده: فيه وردية شغالة من جهاز تاني
    if v.opened_by = auth.uid() and v.opening_cash = coalesce(p_opening, 0) and v.opened_at > now() - interval '2 minutes' then return v; end if;
    raise exception 'shift_already_open';
  end if;
  -- قفل آخر وردية: تسليم كاشها ما يتسجلش في نفس اللحظة
  select * into v_last from public.shifts s where s.tenant_id = p_tenant and s.truck_id = p_truck and s.closed_at is not null order by s.closed_at desc limit 1 for update;
  if v_last.id is not null then
    select v_last.counted_cash - coalesce(sum(m.amount), 0) into v_left from public.cash_movements m where m.shift_id = v_last.id and m.after_close;
    v_gap := coalesce(p_opening, 0) - v_left;
  end if;
  begin
    insert into public.shifts (tenant_id, truck_id, opened_by, opening_cash, opening_gap)
    values (p_tenant, p_truck, auth.uid(), coalesce(p_opening, 0), v_gap) returning * into v;
  exception when unique_violation then raise exception 'shift_already_open';
  end;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, auth.uid(), 'open', 'shift', v.id::text, jsonb_build_object('opening_cash', v.opening_cash, 'truck_id', p_truck, 'opening_gap', v_gap, 'left_cash', v_left));
  if v_gap <> 0 then
    perform app.raise_alert(p_tenant, p_truck, 'opening_gap', case when v_gap < -(app.alert_rules_of(p_tenant)).shortage_limit then 'bad' else 'warn' end, auth.uid(), 'gap:' || v.id,
      jsonb_build_object('shift_id', v.id, 'gap', v_gap, 'opening_cash', v.opening_cash, 'left_cash', v_left, 'closed_by', v_last.closed_by));
  end if;
  return v;
end $$;

create or replace function public.shift_summary(p_shift uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.shifts; n jsonb; v_late numeric(12, 2);
begin
  select * into s from public.shifts x where x.id = p_shift;
  if not found or not app.can_run_shift(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.closed_at is null then
    n := app.shift_numbers(s, now());
    if app.is_manager(s.tenant_id) or not (app.alert_rules_of(s.tenant_id)).blind_count then return n; end if;
    -- العدّ قبل الرقم: المندوب يشوف اللي هو سجّله بس
    return jsonb_build_object('blind', true, 'opening_cash', n -> 'opening_cash', 'unpaid_count', n -> 'unpaid_count', 'unpaid_total', n -> 'unpaid_total',
      'cash_in', n -> 'cash_in', 'cash_expenses', n -> 'cash_expenses', 'handovers', n -> 'handovers');
  end if;
  -- مقفولة: الأرقام زي ما اتقفلت. الكاش اللي وقته جواها واترفع بعد التقفيل بيبان لوحده
  v_late := (app.shift_numbers(s, s.closed_at) ->> 'expected_cash')::numeric - s.expected_cash;
  return s.summary || jsonb_build_object('late_cash', v_late, 'corrected_difference', s.counted_cash - s.expected_cash - v_late,
    'handed_after', (select coalesce(sum(m.amount), 0) from public.cash_movements m where m.shift_id = s.id and m.after_close));
end $$;

create or replace function public.close_shift(p_shift uuid, p_counted numeric, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.shifts; v_sum jsonb; v_expected numeric(12, 2); v_diff numeric(12, 2); v_now timestamptz; r public.alert_rules; v_who uuid; v_short int;
begin
  -- القفل بيستنى أي دفعة أو حركة درج لسه بتتسجل على الوردية
  select * into s from public.shifts x where x.id = p_shift for update;
  if not found or not app.can_run_shift(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.closed_at is not null then raise exception 'shift_closed'; end if;
  if p_counted is null or p_counted < 0 or p_counted > 1000000 then raise exception 'invalid_amount'; end if;
  p_counted := round(p_counted, 2);
  v_now := clock_timestamp();
  v_sum := app.shift_numbers(s, v_now);
  v_expected := (v_sum ->> 'expected_cash')::numeric;
  v_diff := p_counted - v_expected;
  v_sum := v_sum || jsonb_build_object('counted_cash', p_counted, 'difference', v_diff);
  update public.shifts set closed_at = v_now, closed_by = auth.uid(), expected_cash = v_expected, counted_cash = p_counted,
    note = nullif(trim(coalesce(p_note, '')), ''), summary = v_sum
  where id = p_shift returning * into s;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (s.tenant_id, auth.uid(), 'close', 'shift', s.id::text, v_sum);

  r := app.alert_rules_of(s.tenant_id);
  if abs(v_diff) > r.shortage_limit then
    perform app.raise_alert(s.tenant_id, s.truck_id, case when v_diff < 0 then 'shortage' else 'overage' end, case when v_diff < 0 then 'bad' else 'warn' end, s.opened_by, 'diff:' || s.id,
      jsonb_build_object('shift_id', s.id, 'difference', v_diff, 'expected_cash', v_expected, 'counted_cash', p_counted, 'closed_by', s.closed_by, 'note', s.note));
  end if;
  -- «ادفع بعدين» لسه مفتوح وقت التقفيل: ممكن فلوسه اتقبضت وما اتسجلتش
  if (v_sum ->> 'unpaid_count')::int > 0 then
    perform app.raise_alert(s.tenant_id, s.truck_id, 'unpaid_at_close', 'bad', auth.uid(), 'unpaid_close:' || s.id,
      jsonb_build_object('shift_id', s.id, 'count', v_sum -> 'unpaid_count', 'total', v_sum -> 'unpaid_total'));
  end if;
  -- عجز متكرر: أي عجز من ريال وفوق (حتى لو تحت حد التنبيه)، لأي حد فتح أو قفل، ما عدا المالك
  if v_diff <= -1 then
    for v_who in
      select distinct u from unnest(array[s.opened_by, s.closed_by]) u
      where not exists (select 1 from public.memberships m where m.tenant_id = s.tenant_id and m.user_id = u and m.role = 'owner') order by u
    loop
      select count(*) into v_short from (
        select x.counted_cash - x.expected_cash d from public.shifts x
        where x.tenant_id = s.tenant_id and x.closed_at is not null and v_who in (x.opened_by, x.closed_by)
          -- وردية فاضية ومظبوطة ما تتعدّش، عشان ما تزقّش العجز بره الحساب
          and (x.counted_cash <> x.expected_cash or exists (select 1 from public.payments p where p.tenant_id = x.tenant_id and p.shift_id = x.id and p.method = 'cash')) order by x.closed_at desc limit r.repeat_window) z where z.d <= -1;
      if v_short >= r.repeat_count then
        perform app.raise_alert(s.tenant_id, s.truck_id, 'repeat_shortage', 'bad', v_who, 'repeat:' || v_who || ':' || s.id,
          jsonb_build_object('shift_id', s.id, 'count', v_short, 'window', r.repeat_window));
      end if;
    end loop;
  end if;
  perform app.scan(s.tenant_id);
  return v_sum;
end $$;

-- ---------- 5) حركة الدرج ----------
-- p_by هو اللي عمل الحركة. الصلاحية بتتراجع في الدوال اللي بتنادّيها
create or replace function app.write_movement(p_shift uuid, p_kind app.cash_movement_kind, p_amount numeric, p_category app.expense_category, p_note text, p_by uuid, p_receiver uuid)
returns public.cash_movements language plpgsql volatile security definer set search_path = '' as $$
declare s public.shifts; m public.cash_movements; v_note text := left(nullif(trim(coalesce(p_note, '')), ''), 200); v_after boolean := false; v_exp uuid;
begin
  if p_amount is null or p_amount = 'NaN' or p_amount <= 0 or p_amount > 1000000 or p_amount <> round(p_amount, 2) then raise exception 'invalid_amount'; end if;
  if p_kind = 'expense' and p_category is null then raise exception 'category_required'; end if;
  select * into s from public.shifts x where x.id = p_shift for update;
  if s.closed_at is not null then
    -- بعد التقفيل: تسليم كاش آخر وردية بس، وقبل ما اللي بعدها تتفتح
    if p_kind <> 'handover' or exists (select 1 from public.shifts n where n.tenant_id = s.tenant_id and n.truck_id = s.truck_id and n.id <> s.id and (n.closed_at is null or n.closed_at > s.closed_at)) then
      raise exception 'shift_closed';
    end if;
    if p_amount > s.counted_cash - (select coalesce(sum(x.amount), 0) from public.cash_movements x where x.shift_id = s.id and x.after_close) then raise exception 'more_than_counted'; end if;
    v_after := true;
  end if;
  if p_kind = 'expense' then
    insert into public.expenses (tenant_id, truck_id, category, amount, note, created_by) values (s.tenant_id, s.truck_id, p_category, p_amount, v_note, p_by) returning id into v_exp;
  end if;
  insert into public.cash_movements (tenant_id, truck_id, shift_id, kind, amount, category, note, by, received_by, expense_id, after_close)
  values (s.tenant_id, s.truck_id, s.id, p_kind, p_amount, case when p_kind = 'expense' then p_category end, v_note, p_by, case when p_kind = 'handover' then p_receiver end, v_exp, v_after)
  returning * into m;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data) values (s.tenant_id, p_by, p_kind::text, 'cash', m.id::text, to_jsonb(m));
  return m;
end $$;

create or replace function public.add_cash_movement(p_shift uuid, p_kind app.cash_movement_kind, p_amount numeric, p_category app.expense_category, p_note text) returns public.cash_movements
language plpgsql security definer set search_path = '' as $$
declare s public.shifts; m public.cash_movements; v_total numeric(12, 2);
begin
  select * into s from public.shifts x where x.id = p_shift;
  if not found or not app.can_run_shift(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_kind is null then raise exception 'invalid_kind'; end if;
  if not app.is_manager(s.tenant_id) then
    -- المندوب بيسلّم برمز المستلم: السيرفر بيتأكد من الرمز وينادّي record_handover
    if p_kind = 'handover' then raise exception 'pin_required' using errcode = '42501'; end if;
    if p_kind = 'expense' and p_category is not null and nullif(trim(coalesce(p_note, '')), '') is null then raise exception 'note_required'; end if;
  end if;
  -- المدير بيسجل إنه هو اللي استلم
  m := app.write_movement(p_shift, p_kind, p_amount, p_category, p_note, auth.uid(), auth.uid());
  if p_kind = 'handover' and not app.is_owner(s.tenant_id) then
    -- أدمن استلم من غير تأكيد حد تاني
    perform app.raise_alert(s.tenant_id, s.truck_id, 'admin_handover', 'warn', auth.uid(), 'handover:' || m.id, jsonb_build_object('shift_id', s.id, 'amount', m.amount, 'note', m.note));
  elsif p_kind = 'expense' and not app.is_manager(s.tenant_id) then
    select sum(x.amount) into v_total from public.cash_movements x where x.tenant_id = s.tenant_id and x.shift_id = s.id and x.kind = 'expense';
    if v_total > (app.alert_rules_of(s.tenant_id)).expense_limit then
      perform app.raise_alert(s.tenant_id, s.truck_id, 'big_expense', 'warn', auth.uid(), 'expense:' || m.id, jsonb_build_object('shift_id', s.id, 'amount', m.amount, 'total', v_total, 'note', m.note));
    end if;
  end if;
  return m;
end $$;

-- للسيرفر بس (service_role)، بعد ما يتأكد من رمز المستلم
create or replace function public.record_handover(p_shift uuid, p_amount numeric, p_note text, p_by uuid, p_receiver uuid) returns public.cash_movements
language plpgsql security definer set search_path = '' as $$
declare s public.shifts; v_receiver uuid;
begin
  select * into s from public.shifts x where x.id = p_shift;
  if not found or not exists (select 1 from public.memberships m where m.tenant_id = s.tenant_id and m.user_id = p_by and m.active
      and (m.role in ('owner', 'admin') or (m.role = 'runner' and m.truck_id = s.truck_id))) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select m.user_id into v_receiver from public.memberships m where m.id = p_receiver and m.tenant_id = s.tenant_id and m.active and m.role in ('owner', 'admin');
  if v_receiver is null then raise exception 'invalid_receiver'; end if;
  return app.write_movement(p_shift, 'handover', p_amount, null, p_note, p_by, v_receiver);
end $$;

-- تراجع عن حركة غلط: سطر عكسي، والمصروف بيتشال. للمدير، والوردية لسه مفتوحة
create or replace function public.void_cash_movement(p_movement uuid, p_reason text) returns public.cash_movements
language plpgsql security definer set search_path = '' as $$
declare m public.cash_movements; r public.cash_movements; s public.shifts; v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200);
begin
  select * into m from public.cash_movements x where x.id = p_movement;
  if not found or not app.is_manager(m.tenant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'reason_required'; end if;
  select * into s from public.shifts x where x.id = m.shift_id for update;
  if s.closed_at is not null then raise exception 'shift_closed'; end if;
  if m.reverses is not null or exists (select 1 from public.cash_movements x where x.reverses = m.id) then raise exception 'already_voided'; end if;
  insert into public.cash_movements (tenant_id, truck_id, shift_id, kind, amount, category, note, by, received_by, expense_id, reverses)
  values (m.tenant_id, m.truck_id, m.shift_id, m.kind, -m.amount, m.category, v_reason, auth.uid(), m.received_by, m.expense_id, m.id) returning * into r;
  delete from public.expenses where id = m.expense_id;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data) values (m.tenant_id, auth.uid(), 'void', 'cash', m.id::text, to_jsonb(r));
  if not app.is_owner(m.tenant_id) then
    perform app.raise_alert(m.tenant_id, m.truck_id, 'movement_void', 'bad', auth.uid(), 'void:' || m.id, jsonb_build_object('shift_id', m.shift_id, 'kind', m.kind, 'amount', m.amount, 'reason', v_reason));
  end if;
  return r;
end $$;

-- ---------- 6) الطلب المرفوض على الجهاز ----------
create or replace function public.report_rejected(p_tenant uuid, p_order jsonb, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := (p_order ->> 'id')::uuid; v_truck uuid := (p_order ->> 'truck_id')::uuid; v_total numeric(12, 2); v_seq numeric; v_dev uuid; v_reason text := left(coalesce(nullif(trim(p_reason), ''), 'اترفض'), 200);
begin
  if not app.can_run_shift(p_tenant, v_truck) then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(p_order::text) > 20000 then raise exception 'too_large'; end if;
  if exists (select 1 from public.orders o where o.id = v_id) then return; end if; -- اترفع فعلاً
  if jsonb_typeof(p_order -> 'client_total') = 'number' and (p_order ->> 'client_total')::numeric between 0 and 9999999 then v_total := (p_order ->> 'client_total')::numeric; end if;
  if jsonb_typeof(p_order -> 'device_seq') = 'number' and (p_order ->> 'device_seq')::numeric between 1 and 1000000000 then
    v_dev := nullif(p_order ->> 'device_id', '')::uuid; v_seq := trunc((p_order ->> 'device_seq')::numeric);
  end if;
  insert into public.rejected_orders (id, tenant_id, truck_id, payload, reason, total, device_id, device_seq, by)
  values (v_id, p_tenant, v_truck, p_order, v_reason, v_total, v_dev, case when v_dev is not null then v_seq end, auth.uid())
  on conflict (id) do nothing;
  if found then
    perform app.raise_alert(p_tenant, v_truck, 'rejected_order', 'bad', auth.uid(), 'rejected:' || v_id, jsonb_build_object('rejected_id', v_id, 'total', v_total, 'reason', v_reason));
  end if;
end $$;

create or replace function public.close_rejected(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rejected_orders; v_note text := left(nullif(trim(coalesce(p_note, '')), ''), 200);
begin
  select * into r from public.rejected_orders x where x.id = p_id for update;
  if not found or not app.is_manager(r.tenant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_note is null then raise exception 'reason_required'; end if;
  if r.closed_at is not null then return; end if;
  update public.rejected_orders set closed_at = now(), closed_by = auth.uid(), close_note = v_note where id = p_id;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (r.tenant_id, auth.uid(), 'close', 'rejected', r.id::text, jsonb_build_object('total', r.total, 'reason', r.reason, 'note', v_note));
end $$;

-- ---------- 7) الطلب والدفع ----------
create or replace function app.guard_order_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role app.member_role := app.my_role(new.tenant_id);
begin
  if new.id <> old.id or new.tenant_id <> old.tenant_id or new.truck_id <> old.truck_id or new.number is distinct from old.number
     or new.total <> old.total or new.cost_total <> old.cost_total or new.created_by <> old.created_by or new.created_at <> old.created_at
     or new.business_day <> old.business_day or new.client_total is distinct from old.client_total or new.customer_id is distinct from old.customer_id
     or (old.payment_status <> 'unpaid' and (new.paid_at is distinct from old.paid_at or new.vat_amount <> old.vat_amount or new.vat_rate <> old.vat_rate)) then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  -- المتسلّم مقفول. الاستثناء الوحيد: مرتجع بعد التسليم (refund_order)
  if old.status in ('delivered', 'cancelled') and (new.status <> old.status or new.payment_status <> old.payment_status)
     and not (old.status = 'delivered' and new.status = 'delivered' and old.payment_status = 'paid' and new.payment_status::text = 'refunded' and new.refunded_at is not null) then
    raise exception 'order_closed';
  end if;

  if new.status <> old.status then
    if auth.uid() is not null then
      if v_role = 'kitchen' and not (old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready')) then
        raise exception 'kitchen_forbidden' using errcode = '42501';
      end if;
      if not ((old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready'), ('ready','delivered'))
              or new.status = 'cancelled') then
        raise exception 'invalid_transition';
      end if;
    end if;
    if new.status = 'delivered' and new.payment_status <> 'paid' then raise exception 'deliver_requires_payment'; end if;
    if new.status = 'cancelled' then new.cancelled_at := now(); new.cancelled_by := auth.uid(); end if;
    if new.status = 'preparing' then new.preparing_at := now(); end if;
    if new.status = 'ready' then new.ready_at := now(); end if;
    if new.status = 'delivered' then new.delivered_at := now(); end if;
  end if;
  return new;
end $$;

-- المرتجع: سطر سالب بكل طريقة، وإشعار دائن لو فيه فاتورة. يرجّع رقم الإشعار
create or replace function app.write_refund(o public.orders, p_reason text) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare v_shift uuid; i public.invoices; v_num bigint;
begin
  v_shift := case when exists (select 1 from app.order_balance(o.id) b where b.method = 'cash') then app.cash_shift(o.tenant_id, o.truck_id) else app.shift_at(o.tenant_id, o.truck_id, now()) end;
  insert into public.payments (tenant_id, truck_id, order_id, shift_id, kind, method, amount, bank_account_id, at, by, reason)
  select o.tenant_id, o.truck_id, o.id, v_shift, 'refund', b.method, -b.amount, b.bank_account_id, now(), auth.uid(), p_reason from app.order_balance(o.id) b;
  select * into i from public.invoices x where x.tenant_id = o.tenant_id and x.order_id = o.id;
  if found then
    update public.invoice_counters c set last_credit_note = c.last_credit_note + 1 where c.tenant_id = o.tenant_id returning c.last_credit_note into v_num;
    insert into public.credit_notes (tenant_id, number, invoice_id, total, vat, issued_at, qr_tlv)
    values (o.tenant_id, v_num, i.id, i.total, coalesce(i.vat, 0), now(),
            case when i.vat_number is not null then app.zatca_tlv(i.seller_name, i.vat_number, now(), i.total, i.vat) end);
  end if;
  return v_num;
end $$;

create or replace function public.advance_order(p_order uuid, p_to app.order_status) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_see_truck(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_to is null or p_to not in ('preparing', 'ready', 'delivered') then raise exception 'invalid_transition'; end if;
  if o.status = p_to then return app.mask_order(o); end if;
  update public.orders set status = p_to where id = p_order returning * into o;
  return app.mask_order(o);
end $$;

create or replace function public.pay_order(p_order uuid, p_parts jsonb) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_parts jsonb; v_vat record; v_shift uuid;
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.payment_status <> 'unpaid' then
    -- نفس الدفعة اتبعتت تاني (دوستين، أو الرد ضاع): نرجّع نفس النتيجة
    if o.payment_status = 'paid' and o.total = 0 then return app.mask_order(o); end if; -- مفيش سطر نقارن بيه
    if o.payment_status = 'paid' and jsonb_typeof(p_parts) = 'array' and jsonb_array_length(p_parts) > 0 and not exists (
      select 1 from jsonb_array_elements(p_parts) x
      where not exists (select 1 from public.payments p where p.order_id = o.id and p.kind = 'sale' and p.id::text = lower(x ->> 'id') and p.method::text = x ->> 'method'
                        and (nullif(x ->> 'amount', '') is null or p.amount = (x ->> 'amount')::numeric))) then
      return app.mask_order(o);
    end if;
    raise exception 'already_paid';
  end if;
  if o.status = 'cancelled' then raise exception 'order_closed'; end if;

  v_parts := app.clean_parts(o.tenant_id, o.total, p_parts);
  v_shift := case when exists (select 1 from jsonb_array_elements(v_parts) x where x ->> 'method' = 'cash' and (x ->> 'amount')::numeric > 0)
    then app.cash_shift(o.tenant_id, o.truck_id) else app.shift_at(o.tenant_id, o.truck_id, now()) end;
  perform app.write_sale(o, v_parts, now(), v_shift);
  select * into v_vat from app.vat_of(o.tenant_id, o.total);
  update public.orders set payment_status = 'paid', paid_at = now(), payment_method = (v_parts -> 0 ->> 'method')::app.payment_method,
    bank_account_id = (v_parts -> 0 ->> 'bank_account_id')::uuid, vat_rate = v_vat.rate, vat_amount = v_vat.amount
  where id = p_order returning * into o;
  update public.customers c set total_paid = c.total_paid + o.total where c.id = o.customer_id;
  perform app.log_order(o.tenant_id, o.id, 'payment', jsonb_build_object(
    'from', jsonb_build_object('status', o.status, 'payment', 'unpaid'),
    'to', jsonb_build_object('status', o.status, 'payment', 'paid', 'method', o.payment_method), 'parts', v_parts));
  return app.mask_order(o);
end $$;

create or replace function public.change_payment_method(p_order uuid, p_method app.payment_method, p_bank uuid, p_reason text) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_parts jsonb; v_from jsonb; v_shift uuid; v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200);
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.is_manager(o.tenant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'reason_required'; end if;
  if o.payment_status <> 'paid' then raise exception 'not_paid'; end if;
  v_parts := app.clean_parts(o.tenant_id, o.total, jsonb_build_array(jsonb_build_object('method', p_method, 'bank_account_id', p_bank))) -> 0;

  select coalesce(jsonb_agg(to_jsonb(b)), '[]') into v_from from app.order_balance(o.id) b;
  -- نفس الطريقة ونفس الحساب: مفيش حاجة تتسجل
  if jsonb_array_length(v_from) = 1 and v_from -> 0 ->> 'method' = v_parts ->> 'method'
     and v_from -> 0 ->> 'bank_account_id' is not distinct from v_parts ->> 'bank_account_id' then return o; end if;

  if o.total > 0 then
    v_shift := case when p_method = 'cash' or exists (select 1 from jsonb_array_elements(v_from) x where x ->> 'method' = 'cash')
      then app.cash_shift(o.tenant_id, o.truck_id) else app.shift_at(o.tenant_id, o.truck_id, now()) end;
    insert into public.payments (tenant_id, truck_id, order_id, shift_id, kind, method, amount, bank_account_id, at, by, reason)
    select o.tenant_id, o.truck_id, o.id, v_shift, 'correction'::app.payment_kind, b.method, -b.amount, b.bank_account_id, now(), auth.uid(), v_reason from app.order_balance(o.id) b
    union all
    select o.tenant_id, o.truck_id, o.id, v_shift, 'correction'::app.payment_kind, (v_parts ->> 'method')::app.payment_method, o.total, (v_parts ->> 'bank_account_id')::uuid, now(), auth.uid(), v_reason;
  end if;
  update public.orders set payment_method = (v_parts ->> 'method')::app.payment_method, bank_account_id = (v_parts ->> 'bank_account_id')::uuid
  where id = p_order returning * into o;
  perform app.log_order(o.tenant_id, o.id, 'payment_method', jsonb_build_object('from', v_from, 'to', v_parts, 'reason', v_reason));
  return o;
end $$;

create or replace function public.cancel_order(p_order uuid, p_reason text, p_refund boolean) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_role app.member_role; v_paid boolean; v_refund boolean; v_num bigint; v_mine int; v_cancels int; r public.alert_rules;
  v_from jsonb; v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200);
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_see_truck(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  v_role := app.my_role(o.tenant_id);
  if v_role = 'kitchen' then raise exception 'kitchen_forbidden' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'cancel_requires_reason'; end if;
  if o.status in ('delivered', 'cancelled') then raise exception 'order_closed'; end if;
  v_paid := o.payment_status = 'paid';
  if v_paid and v_role not in ('owner', 'admin') then raise exception 'runner_cannot_cancel_paid' using errcode = '42501'; end if;
  if v_paid and p_refund is null then raise exception 'refund_choice_required'; end if;
  if not v_paid and p_refund then raise exception 'not_paid'; end if;
  v_refund := v_paid and p_refund;
  v_from := jsonb_build_object('status', o.status, 'payment', o.payment_status);

  if v_refund then v_num := app.write_refund(o, v_reason); end if;

  update public.orders set status = 'cancelled', cancel_reason = v_reason,
    payment_status = case when v_refund then 'refunded' else o.payment_status::text end::app.payment_status
  where id = p_order returning * into o;
  update public.customers c set orders_count = greatest(0, c.orders_count - 1),
    total_paid = greatest(0, c.total_paid - case when v_refund then o.total else 0 end)
  where c.id = o.customer_id;
  perform app.log_order(o.tenant_id, o.id, 'cancel', jsonb_build_object('from', v_from,
    'to', jsonb_build_object('status', o.status, 'payment', o.payment_status, 'method', o.payment_method),
    'reason', v_reason, 'refunded', v_refund, 'credit_note', v_num));

  -- إلغاء كتير: نسبة من طلبات نفس الموظف النهارده
  select count(*) into v_cancels from public.orders x
  where x.tenant_id = o.tenant_id and x.cancelled_by = auth.uid() and x.cancelled_at >= app.day_start(o.tenant_id, app.business_day(o.tenant_id, now()));
  select count(*) into v_mine from public.orders x
  where x.tenant_id = o.tenant_id and x.created_by = auth.uid() and x.business_day = app.business_day(o.tenant_id, now());
  r := app.alert_rules_of(o.tenant_id);
  if v_cancels >= r.cancel_min and v_cancels * 100 > r.cancel_pct * greatest(v_mine, v_cancels) then
    perform app.raise_alert(o.tenant_id, o.truck_id, 'many_cancels', 'bad', auth.uid(), 'cancels:' || auth.uid() || ':' || app.business_day(o.tenant_id, now()),
      jsonb_build_object('cancels', v_cancels, 'orders', v_mine));
  end if;
  return app.mask_order(o);
end $$;

-- مرتجع لطلب اتسلّم: المبلغ كله، والطلب يفضل متسلّم، وتكلفته بتبقى هدر في التقرير
create or replace function public.refund_order(p_order uuid, p_reason text) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_num bigint; v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200);
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.is_manager(o.tenant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'reason_required'; end if;
  if o.status <> 'delivered' then raise exception 'not_delivered'; end if;
  if o.payment_status::text = 'refunded' then return o; end if; -- دوستين = مرتجع واحد
  v_num := app.write_refund(o, v_reason);
  update public.orders set payment_status = 'refunded', refunded_at = now(), refunded_by = auth.uid(), refund_reason = v_reason where id = p_order returning * into o;
  update public.customers c set total_paid = greatest(0, c.total_paid - o.total) where c.id = o.customer_id;
  perform app.log_order(o.tenant_id, o.id, 'refund', jsonb_build_object('reason', v_reason, 'amount', o.total, 'credit_note', v_num));
  return o;
end $$;

-- جديد: من غير وردية مفيش كاش (إلا بدون نت بعلامة no_shift)، ورقم الجهاز device_id/device_seq
create or replace function public.place_order(p_tenant uuid, p_order jsonb)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p_order ->> 'id')::uuid;
  v_truck uuid := (p_order ->> 'truck_id')::uuid;
  v_role app.member_role := app.my_role(p_tenant);
  v_existing public.orders;
  v_order public.orders;
  v_customer uuid;
  v_plate text := nullif(upper(regexp_replace(coalesce(p_order ->> 'plate', ''), '\s+', '', 'g')), '');
  v_phone text := nullif(trim(coalesce(p_order ->> 'phone', '')), '');
  v_device timestamptz := nullif(p_order ->> 'device_created_at', '')::timestamptz;
  v_sent timestamptz := nullif(p_order ->> 'sent_at', '')::timestamptz;
  v_menu timestamptz := nullif(p_order ->> 'menu_at', '')::timestamptz;
  v_client numeric(12, 2) := nullif(p_order ->> 'client_total', '')::numeric;
  v_real timestamptz;
  v_at timestamptz;
  v_parts jsonb;
  v_shift uuid;
  v_flag text;
  v_vat record;
  v_day date;
  v_offline boolean := coalesce((p_order ->> 'offline')::boolean, false);
  v_dev uuid := nullif(p_order ->> 'device_id', '')::uuid;
  v_seq numeric := nullif(p_order ->> 'device_seq', '')::numeric;
  v_cash numeric(12, 2);
  v_open boolean;
  v_last uuid;
  v_num int;
  v_qty int;
  v_price numeric(10, 2);
  v_unit_cost numeric(10, 2);
  v_total numeric(12, 2) := 0;
  v_cost numeric(12, 2) := 0;
  v_items jsonb := '[]';
  v_old jsonb := '[]';
  it jsonb;
  p public.products;
begin
  if v_role is null or v_role not in ('owner', 'admin', 'runner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not app.can_see_truck(p_tenant, v_truck) then raise exception 'forbidden_truck' using errcode = '42501'; end if;

  if v_client = 'NaN' or v_client < 0 then v_client := null; end if;

  -- نفس الطلب انرفع قبل؟ نرجّعه بدون ما نكرره
  select * into v_existing from public.orders o where o.id = v_id;
  if found then
    if v_existing.tenant_id <> p_tenant or not app.can_see_truck(p_tenant, v_existing.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
    return app.mask_order(v_existing);
  end if;

  -- وقت البيع الحقيقي = وقت الجهاز، بعد تصحيح فرق ساعته (لو بعت وقته ساعة الرفع). لقدّام أو أقدم من 24 ساعة ← وقت السيرفر
  v_real := v_device + coalesce(now() - v_sent, interval '0');
  v_at := case when v_real between now() - interval '24 hours' and now() then v_real else now() end;
  v_day := app.business_day(p_tenant, v_at);

  if jsonb_array_length(coalesce(p_order -> 'items', '[]'::jsonb)) = 0 then raise exception 'empty_order'; end if;

  -- الأسعار والتكلفة من السيرفر (مو من الجهاز): اللي كان ساري وقت ما الجهاز نزّل المنيو
  if v_menu is not null and v_menu not between now() - interval '24 hours' and now() then v_menu := null; end if;
  for it in select * from jsonb_array_elements(p_order -> 'items') loop
    select * into p from public.products pr where pr.id = (it ->> 'product_id')::uuid and pr.tenant_id = p_tenant;
    if not found then raise exception 'unknown_product'; end if;
    v_qty := coalesce(nullif(it ->> 'qty', '')::int, 1);
    if v_qty not between 1 and 99 then raise exception 'invalid_qty'; end if;
    v_price := p.price; v_unit_cost := p.cost;
    if v_menu is not null then
      select h.price, h.cost into v_price, v_unit_cost from public.product_prices h
      where h.tenant_id = p_tenant and h.product_id = p.id and h.valid_from <= v_menu order by h.valid_from desc, h.id desc limit 1;
      if not found then v_price := p.price; v_unit_cost := p.cost; end if;
      if v_price <> p.price then v_old := v_old || jsonb_build_object('product_id', p.id, 'name', p.name, 'used', v_price, 'current', p.price, 'qty', v_qty); end if;
    end if;
    v_total := v_total + v_qty * v_price;
    v_cost := v_cost + v_qty * v_unit_cost;
    v_items := v_items || jsonb_build_object('product_id', p.id, 'name', p.name, 'qty', v_qty, 'unit_price', v_price, 'unit_cost', v_unit_cost,
      'sugar', case when p.has_sugar then coalesce(nullif(it ->> 'sugar', ''), 'normal') end, 'note', nullif(it ->> 'note', ''));
  end loop;

  -- الدفع: parts، أو paid + payment_method القديم
  if jsonb_typeof(p_order -> 'parts') = 'array' and jsonb_array_length(p_order -> 'parts') > 0 then
    v_parts := app.clean_parts(p_tenant, v_total, p_order -> 'parts');
  elsif coalesce((p_order ->> 'paid')::boolean, false) then
    v_parts := app.clean_parts(p_tenant, v_total, jsonb_build_array(jsonb_build_object('method', p_order ->> 'payment_method', 'bank_account_id', p_order ->> 'bank_account_id')));
  end if;
  select * into v_vat from app.vat_of(p_tenant, v_total);

  -- الوردية قبل العميل (نفس ترتيب القفل في pay_order وcancel_order، وإلا deadlock مع التقفيل)
  v_cash := coalesce((select sum((x ->> 'amount')::numeric) from jsonb_array_elements(v_parts) x where x ->> 'method' = 'cash'), 0);
  v_shift := app.shift_at(p_tenant, v_truck, v_at);
  v_open := v_shift is not null; -- كان فيه وردية وقت البيع؟
  if v_shift is null and v_at < now() then
    -- وقت الجهاز وقع بين ورديتين: على الوردية المفتوحة، عشان الكاش ما يختفيش بتأخير ساعة الجهاز
    v_shift := app.shift_at(p_tenant, v_truck, now());
    if v_shift is not null then v_flag := 'outside_shift'; end if;
  elsif exists (select 1 from public.shifts s where s.id = v_shift and s.closed_at is not null) then
    v_flag := 'late_cash';
  end if;
  if v_cash > 0 and v_shift is null then
    -- بدون نت: العميل دفع ومشي، فالطلب يتقبل بعلامة ويظهر للمالك. غير كده: افتح الوردية الأول
    if not v_offline then raise exception 'shift_required'; end if;
    v_flag := 'no_shift';
  end if;
  if v_cash = 0 then v_flag := null; end if;
  if v_dev is null or v_seq is null or v_seq not between 1 and 1000000000 or v_seq <> trunc(v_seq) then v_seq := null; end if;

  -- العميل باللوحة (أو الجوال لو ما فيه لوحة)
  if v_plate is not null then
    insert into public.customers (tenant_id, plate, car_type, car_color, phone)
    values (p_tenant, v_plate, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', ''), v_phone)
    on conflict (tenant_id, plate) where plate is not null do update
      set car_type = coalesce(excluded.car_type, public.customers.car_type),
          car_color = coalesce(excluded.car_color, public.customers.car_color),
          phone = coalesce(excluded.phone, public.customers.phone)
    returning id into v_customer;
  elsif v_phone is not null then
    select c.id into v_customer from public.customers c where c.tenant_id = p_tenant and c.phone = v_phone limit 1;
    if v_customer is null then
      insert into public.customers (tenant_id, phone, car_type, car_color)
      values (p_tenant, v_phone, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', '')) returning id into v_customer;
    end if;
  end if;

  insert into public.order_counters (tenant_id, truck_id, business_day, last_number) values (p_tenant, v_truck, v_day, 1)
  on conflict (tenant_id, truck_id, business_day) do update set last_number = public.order_counters.last_number + 1
  returning last_number into v_num;

  insert into public.orders (id, tenant_id, truck_id, number, business_day, customer_id, car_type, car_color, plate, phone, note,
                             payment_status, payment_method, bank_account_id, total, cost_total, client_total, vat_rate, vat_amount,
                             created_by, device_created_at, paid_at, device_id, device_seq)
  values (v_id, p_tenant, v_truck, v_num, v_day, v_customer, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', ''),
          v_plate, v_phone, nullif(p_order ->> 'note', ''),
          case when v_parts is null then 'unpaid' else 'paid' end::app.payment_status,
          coalesce(v_parts -> 0 ->> 'method', 'later')::app.payment_method, (v_parts -> 0 ->> 'bank_account_id')::uuid,
          v_total, v_cost, v_client, v_vat.rate, v_vat.amount, auth.uid(), v_device, case when v_parts is not null then v_at end, v_dev, v_seq)
  returning * into v_order;

  insert into public.order_items (tenant_id, order_id, product_id, name, qty, unit_price, unit_cost, sugar, note)
  select p_tenant, v_id, (x ->> 'product_id')::uuid, x ->> 'name', (x ->> 'qty')::int, (x ->> 'unit_price')::numeric, (x ->> 'unit_cost')::numeric,
         (x ->> 'sugar')::app.sugar_level, x ->> 'note'
  from jsonb_array_elements(v_items) x;

  if v_parts is not null then perform app.write_sale(v_order, v_parts, v_at, v_shift); end if;

  if v_customer is not null then
    update public.customers c set orders_count = c.orders_count + 1, last_order_at = greatest(c.last_order_at, v_at),
      total_paid = c.total_paid + case when v_parts is not null then v_order.total else 0 end
    where c.id = v_customer;
  end if;

  if v_real < now() - interval '24 hours' then
    perform app.log_order(p_tenant, v_id, 'late_upload', jsonb_build_object('device_at', v_device, 'counted_at', v_at, 'total', v_total, 'paid', v_parts is not null));
  end if;
  if v_flag is not null then
    perform app.log_order(p_tenant, v_id, v_flag, jsonb_build_object('at', v_at, 'shift_id', v_shift, 'cash', v_cash));
  elsif not v_open then
    -- بيع من غير وردية على عربة بتشتغل بورديات: تنبيه واحد لكل فترة بين ورديتين
    select s.id into v_last from public.shifts s where s.tenant_id = p_tenant and s.truck_id = v_truck and s.closed_at < v_at order by s.closed_at desc limit 1;
    if v_last is not null then
      perform app.raise_alert(p_tenant, v_truck, 'off_hours', 'warn', auth.uid(), 'off:' || v_last, jsonb_build_object('after_shift', v_last), false);
    end if;
  end if;
  -- جهاز أول مرة يبيع (أو بياناته اتمسحت) على عربة فيها أجهزة قبله
  if v_seq is not null and not exists (select 1 from public.orders x where x.tenant_id = p_tenant and x.device_id = v_dev and x.id <> v_id)
     and exists (select 1 from public.orders x where x.tenant_id = p_tenant and x.truck_id = v_truck and x.device_id <> v_dev) then
    perform app.raise_alert(p_tenant, v_truck, 'new_device', 'warn', auth.uid(), 'device:' || v_dev, jsonb_build_object('device_id', v_dev, 'order_id', v_id, 'number', v_num));
  end if;
  if v_old <> '[]' then perform app.log_order(p_tenant, v_id, 'old_price', jsonb_build_object('menu_at', v_menu, 'items', v_old)); end if;
  if v_client <> v_total then
    perform app.log_order(p_tenant, v_id, 'price_mismatch', jsonb_build_object('client_total', v_client, 'total', v_total));
  end if;
  return app.mask_order(v_order);
end $$;

-- ---------- 8) التقارير ----------
-- التكلفة مقفولة على الأعمدة، فالدالة بتقراها بنفسها بعد ما تتأكد إنه مدير
create or replace function public.profit_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 370 then raise exception 'invalid_range'; end if;
  v_a := app.day_start(p_tenant, p_from);
  v_b := app.day_start(p_tenant, p_to + 1);

  with o as (
    select * from public.orders x
    where x.tenant_id = p_tenant and x.business_day between p_from and p_to and (p_truck is null or x.truck_id = p_truck)
  ),
  pay as (
    select x.*, app.business_day(p_tenant, x.at) as day from public.payments x
    where x.tenant_id = p_tenant and x.at >= v_a and x.at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  sale as ( -- اتدفع في الفترة
    select * from public.orders x where x.tenant_id = p_tenant and x.paid_at >= v_a and x.paid_at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  void as ( -- اتلغى، أو اترجعت فلوسه بعد التسليم، في الفترة
    select * from public.orders x where x.tenant_id = p_tenant
      and ((x.cancelled_at >= v_a and x.cancelled_at < v_b) or (x.refunded_at >= v_a and x.refunded_at < v_b)) and (p_truck is null or x.truck_id = p_truck)
  ),
  ex as (
    select * from public.expenses e
    where e.tenant_id = p_tenant and e.spent_on between p_from and p_to and (p_truck is null or e.truck_id = p_truck)
  ),
  n as (
    select coalesce((select sum(amount) from pay), 0) revenue,
      coalesce((select -sum(amount) from pay where kind = 'refund'), 0) refunds,
      coalesce((select sum(vat_amount) from sale), 0) - coalesce((select sum(vat_amount) from void where payment_status::text = 'refunded'), 0) vat,
      coalesce((select sum(cost_total) from sale), 0) - coalesce((select sum(cost_total) from void where paid_at is not null), 0) cost,
      coalesce((select sum(cost_total) from void where coalesce(preparing_at, ready_at) is not null), 0) waste,
      coalesce((select sum(amount) from ex), 0) expenses,
      (select count(*) from o where status <> 'cancelled') orders
  )
  select to_jsonb(n) || jsonb_build_object(
    'net', n.revenue - n.vat - n.cost - n.waste - n.expenses,
    'cancelled', (select count(*) from o where status = 'cancelled'),
    'unpaid', coalesce((select sum(total) from o where payment_status = 'unpaid' and status <> 'cancelled'), 0),
    'by_method', (select coalesce(jsonb_object_agg(method, s), '{}'::jsonb) from (select method, sum(amount) s from pay group by 1) x),
    'transfers', (
      select coalesce(jsonb_agg(jsonb_build_object('label', coalesce(b.label, 'بدون حساب'), 'total', x.s, 'count', x.c) order by x.s desc), '[]'::jsonb)
      from (select bank_account_id, sum(amount) s, count(distinct order_id) filter (where amount > 0) c from pay where method = 'transfer' group by 1) x
      left join public.bank_accounts b on b.id = x.bank_account_id where x.s <> 0),
    'top_products', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.revenue desc), '[]'::jsonb) from (
        select i.name, sum(i.qty) qty, sum(i.qty * i.unit_price) revenue, sum(i.qty * (i.unit_price - i.unit_cost)) profit
        from public.order_items i join sale s on s.id = i.order_id
        where i.tenant_id = p_tenant and s.status <> 'cancelled' and s.payment_status = 'paid' group by i.name order by 3 desc limit 8) t),
    'hours', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'orders', c) order by h), '[]'::jsonb)
      from (select extract(hour from created_at at time zone 'Asia/Riyadh')::int h, count(*) c from o where status <> 'cancelled' group by 1) x),
    'staff', (
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(m.display_name, '—'), 'orders', x.c, 'sales', x.s) order by x.s desc), '[]'::jsonb)
      from (
        select uid, sum(c)::int c, sum(s) s from (
          select created_by uid, count(*) c, 0::numeric s from o where status <> 'cancelled' group by 1
          union all
          select q.created_by, 0, sum(pay.amount) from pay join public.orders q on q.id = pay.order_id group by 1) z
        group by 1) x
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = x.uid),
    'customers', (
      select coalesce(jsonb_agg(jsonb_build_object('plate', c.plate, 'car', concat_ws(' · ', c.car_type, c.car_color), 'orders', x.n, 'paid', x.s) order by x.s desc), '[]'::jsonb)
      from (select customer_id, count(*) n, sum(total) s from sale where customer_id is not null and status <> 'cancelled' and payment_status = 'paid' group by 1 order by 3 desc limit 5) x
      join public.customers c on c.id = x.customer_id),
    'expenses_by', (select coalesce(jsonb_object_agg(category, s), '{}'::jsonb) from (select category, sum(amount) s from ex group by 1) x),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object('day', g::date, 'revenue', coalesce(x.s, 0)) order by g), '[]'::jsonb)
      from generate_series(p_from, p_to, interval '1 day') g left join (select day, sum(amount) s from pay group by 1) x on x.day = g::date)
  ) into r from n;
  return r;
end $$;

-- لوحة المطوّر: المبيعات من الدفتر
create or replace function public.platform_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_from timestamptz; v_today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  p_days := least(greatest(coalesce(p_days, 30), 7), 365);
  v_from := ((v_today - (p_days - 1))::timestamp at time zone 'Asia/Riyadh');

  with t as (
    select x.*, app.tenant_active(x.id) as is_active,
           exists (select 1 from public.subscriptions s where s.tenant_id = x.id) as ever_paid
    from public.tenants x
  ),
  o as (select * from public.orders where created_at >= v_from and status <> 'cancelled'),
  pay as ( -- المبيعات من الدفتر، بيوم العربة
    select p.amount, ((p.at at time zone 'Asia/Riyadh') - x.day_cutoff::interval)::date as day
    from public.payments p join public.tenants x on x.id = p.tenant_id where p.at >= v_from + x.day_cutoff::interval
  )
  select jsonb_build_object(
    'days', p_days,
    'tenants', (select count(*) from t),
    'paying', (select count(*) from t where status = 'active' and is_active),
    'trial', (select count(*) from t where status = 'trial' and is_active),
    'trial_expired', (select count(*) from t where status = 'trial' and not is_active),
    'expired', (select count(*) from t where status = 'active' and not is_active),
    'suspended', (select count(*) from t where status = 'suspended'),
    'signups', (select count(*) from t where created_at >= v_from),
    -- التحويل: من اللي عدّى عليهم 14 يوم، كام واحد دفع
    'conversion', (select round(100.0 * count(*) filter (where ever_paid) / nullif(count(*), 0), 1) from t where created_at < now() - interval '14 days'),
    'mrr', coalesce((select sum(app.plan_price(plan, extra_trucks)) from t where status = 'active' and is_active), 0),
    'income_period', coalesce((select sum(amount) from public.subscriptions where created_at >= v_from), 0),
    'income_total', coalesce((select sum(amount) from public.subscriptions), 0),
    'gmv', coalesce((select sum(amount) from pay), 0),
    'orders', (select count(*) from o),
    'active_tenants', (select count(distinct tenant_id) from o),
    'customers', (select count(*) from public.customers),
    'trucks', (select count(*) from public.trucks where active),
    'series', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d, 'signups', s, 'orders', n, 'gmv', g, 'active', a) order by d), '[]'::jsonb) from (
        select g.d::date d,
          (select count(*) from t where (t.created_at at time zone 'Asia/Riyadh')::date = g.d::date) s,
          (select count(*) from o where o.business_day = g.d::date) n,
          coalesce((select sum(amount) from pay where pay.day = g.d::date), 0) g,
          (select count(distinct tenant_id) from o where o.business_day = g.d::date) a
        from generate_series(v_today - (p_days - 1), v_today, interval '1 day') g(d)) x),
    'income_months', (
      select coalesce(jsonb_agg(jsonb_build_object('month', m, 'income', i) order by m), '[]'::jsonb) from (
        select to_char(g.m, 'YYYY-MM') m,
          coalesce((select sum(amount) from public.subscriptions s
                    where date_trunc('month', s.created_at at time zone 'Asia/Riyadh') = g.m), 0) i
        from generate_series(date_trunc('month', now() at time zone 'Asia/Riyadh') - interval '11 months',
                             date_trunc('month', now() at time zone 'Asia/Riyadh'), interval '1 month') g(m)) x),
    'plan_mix', (select coalesce(jsonb_object_agg(plan, c), '{}'::jsonb) from (select plan, count(*) c from t where status = 'active' and is_active group by 1) x),
    'city_mix', (select coalesce(jsonb_agg(jsonb_build_object('city', city, 'tenants', c, 'paying', p) order by c desc), '[]'::jsonb) from (
        select coalesce(city, 'غير محدد') city, count(*) c, count(*) filter (where status = 'active' and is_active) p from t group by 1) x),
    'business_mix', (select coalesce(jsonb_object_agg(business_type, c), '{}'::jsonb) from (select business_type, count(*) c from t group by 1) x),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object('tenant', t.name, 'tenant_id', t.id, 'plan', s.plan, 'amount', s.amount, 'method', s.method,
                                                   'reference', s.reference, 'from', s.period_start, 'until', s.period_end, 'at', s.created_at) order by s.created_at desc), '[]'::jsonb)
      from (select * from public.subscriptions order by created_at desc limit 50) s join public.tenants t on t.id = s.tenant_id)
  ) into r;
  return r;
end $$;

create or replace function public.platform_tenants() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_from timestamptz := now() - interval '30 days';
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into r from (
    select t.id, t.name, t.slug, t.city, t.business_type, t.plan, t.status, t.extra_trucks, t.trial_ends_at, t.paid_until, t.created_at,
      app.tenant_active(t.id) as active,
      app.plan_price(t.plan, t.extra_trucks) as price,
      (select count(*) from public.trucks k where k.tenant_id = t.id and k.active) as trucks,
      (select count(*) from public.memberships m where m.tenant_id = t.id and m.active and m.role <> 'owner') as staff,
      (select count(*) from public.customers c where c.tenant_id = t.id) as customers,
      s.orders, s.sales, s.cost, s.cancelled, s.prep_min, s.offline, s.days_active,
      coalesce((select sum(e.amount) from public.expenses e where e.tenant_id = t.id and e.spent_on >= (v_from at time zone 'Asia/Riyadh')::date), 0) as expenses,
      coalesce((select sum(abs((sh.summary ->> 'difference')::numeric)) from public.shifts sh where sh.tenant_id = t.id and sh.closed_at >= v_from), 0) as shift_gap,
      (select max(o.created_at) from public.orders o where o.tenant_id = t.id) as last_order_at,
      coalesce((select sum(amount) from public.subscriptions sb where sb.tenant_id = t.id), 0) as paid_total,
      (select jsonb_build_object('name', m.display_name, 'email', u.email) from public.memberships m join auth.users u on u.id = m.user_id
        where m.tenant_id = t.id and m.role = 'owner' order by m.created_at limit 1) as owner
    from public.tenants t
    cross join lateral (
      select count(*) filter (where o.status <> 'cancelled') as orders,
             coalesce((select sum(p.amount) from public.payments p where p.tenant_id = t.id and p.at >= v_from), 0) as sales,
             coalesce(sum(o.cost_total) filter (where o.payment_status = 'paid' and o.status <> 'cancelled'), 0) as cost,
             count(*) filter (where o.status = 'cancelled') as cancelled,
             round(avg(extract(epoch from (o.ready_at - o.created_at)) / 60) filter (where o.ready_at is not null)::numeric, 1) as prep_min,
             count(*) filter (where o.device_created_at is not null and o.created_at - o.device_created_at > interval '1 minute') as offline,
             count(distinct o.business_day) filter (where o.created_at > now() - interval '14 days') as days_active
      from public.orders o where o.tenant_id = t.id and o.created_at >= v_from
    ) s
  ) x;
  return r;
end $$;

create or replace function public.platform_tenant(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_today date := (now() at time zone 'Asia/Riyadh')::date; v_from date := v_today - 29;
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.tenants where id = p_id) then return null; end if;

  with o as (select * from public.orders where tenant_id = p_id and business_day between v_from and v_today),
  pay as (
    select p.*, app.business_day(p_id, p.at) as day from public.payments p
    where p.tenant_id = p_id and p.at >= app.day_start(p_id, v_from) and p.at < app.day_start(p_id, v_today + 1)
  )
  select jsonb_build_object(
    'tenant', (select to_jsonb(t) - 'vat_number' || jsonb_build_object('has_vat', t.vat_number is not null, 'active', app.tenant_active(t.id),
                'price', app.plan_price(t.plan, t.extra_trucks)) from public.tenants t where t.id = p_id),
    'owner', (select jsonb_build_object('name', m.display_name, 'email', u.email) from public.memberships m join auth.users u on u.id = m.user_id
              where m.tenant_id = p_id and m.role = 'owner' order by m.created_at limit 1),
    'subscriptions', (select coalesce(jsonb_agg(jsonb_build_object('plan', plan, 'amount', amount, 'method', method, 'reference', reference,
                       'from', period_start, 'until', period_end, 'at', created_at) order by created_at desc), '[]'::jsonb)
                      from public.subscriptions where tenant_id = p_id),
    'totals', jsonb_build_object(
      'orders', (select count(*) from o where status <> 'cancelled'),
      'sales', coalesce((select sum(amount) from pay), 0),
      'cost', coalesce((select sum(cost_total) from o where payment_status = 'paid' and status <> 'cancelled'), 0),
      'expenses', coalesce((select sum(amount) from public.expenses where tenant_id = p_id and spent_on between v_from and v_today), 0),
      'cancelled', (select count(*) from o where status = 'cancelled'),
      'customers', (select count(*) from public.customers where tenant_id = p_id),
      'new_customers', (select count(*) from public.customers c where c.tenant_id = p_id and c.created_at >= (v_from::timestamp at time zone 'Asia/Riyadh')),
      'repeat_customers', (select count(*) from public.customers c where c.tenant_id = p_id and c.orders_count > 1),
      'prep_min', (select round(avg(extract(epoch from (ready_at - created_at)) / 60)::numeric, 1) from o where ready_at is not null),
      'offline', (select count(*) from o where device_created_at is not null and created_at - device_created_at > interval '1 minute'),
      'invoices', (select count(*) from public.invoices i where i.tenant_id = p_id and i.issued_at >= (v_from::timestamp at time zone 'Asia/Riyadh'))
    ),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'orders', n, 'sales', s) order by d), '[]'::jsonb) from (
              select g.d::date d, (select count(*) from o where business_day = g.d::date and status <> 'cancelled') n,
                     coalesce((select sum(amount) from pay where pay.day = g.d::date), 0) s
              from generate_series(v_from, v_today, interval '1 day') g(d)) x),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'orders', c) order by h), '[]'::jsonb) from (
              select extract(hour from created_at at time zone 'Asia/Riyadh')::int h, count(*) c from o where status <> 'cancelled' group by 1) x),
    'top_products', (select coalesce(jsonb_agg(to_jsonb(p) order by p.revenue desc), '[]'::jsonb) from (
              select i.name, sum(i.qty) qty, sum(i.qty * i.unit_price) revenue from public.order_items i join o on o.id = i.order_id
              where i.tenant_id = p_id and o.payment_status = 'paid' and o.status <> 'cancelled' group by i.name order by 3 desc limit 8) p),
    'trucks', (select coalesce(jsonb_agg(jsonb_build_object('name', k.name, 'active', k.active,
                 'orders', (select count(*) from o where o.truck_id = k.id and o.status <> 'cancelled'),
                 'sales', coalesce((select sum(amount) from pay where pay.truck_id = k.id), 0),
                 'location', (select jsonb_build_object('name', l.name, 'lat', l.lat, 'lng', l.lng, 'since', l.started_at) from public.locations l
                              where l.truck_id = k.id and l.tenant_id = p_id order by l.started_at desc limit 1)) order by k.created_at), '[]'::jsonb)
               from public.trucks k where k.tenant_id = p_id),
    'staff', (select coalesce(jsonb_object_agg(role, c), '{}'::jsonb) from (select role, count(*) c from public.memberships where tenant_id = p_id and active group by 1) x),
    'methods', (select coalesce(jsonb_object_agg(payment_method, s), '{}'::jsonb) from (select method as payment_method, sum(amount) s from pay group by 1) x),
    'expenses_by', (select coalesce(jsonb_object_agg(category, s), '{}'::jsonb) from (
              select category, sum(amount) s from public.expenses where tenant_id = p_id and spent_on between v_from and v_today group by 1) x),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('action', action, 'entity', entity, 'at', at) order by at desc), '[]'::jsonb) from (
              select action, entity, at from public.audit_log where tenant_id = p_id order by at desc limit 15) a)
  ) into r;
  return r;
end $$;

-- ---------- 9) الصلاحيات ----------
revoke execute on function app.cash_movements_immutable(), app.expense_guard(), app.alert_from_audit(), app.mask_order(public.orders), app.alert_rules_of(uuid),
  app.raise_alert(uuid, uuid, text, text, uuid, text, jsonb, boolean), app.scan(uuid), app.cash_shift(uuid, uuid), app.write_refund(public.orders, text),
  app.write_movement(uuid, app.cash_movement_kind, numeric, app.expense_category, text, uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.record_handover(uuid, numeric, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_handover(uuid, numeric, text, uuid, uuid) to service_role;
revoke execute on function public.products_with_cost(uuid), public.active_phones(uuid), public.scan_alerts(uuid), public.see_alerts(uuid, uuid[]), public.set_alert_rules(uuid, jsonb),
  public.add_cash_movement(uuid, app.cash_movement_kind, numeric, app.expense_category, text), public.void_cash_movement(uuid, text),
  public.report_rejected(uuid, jsonb, text), public.close_rejected(uuid, text), public.refund_order(uuid, text) from public, anon;
grant execute on function public.products_with_cost(uuid), public.active_phones(uuid), public.scan_alerts(uuid), public.see_alerts(uuid, uuid[]), public.set_alert_rules(uuid, jsonb),
  public.add_cash_movement(uuid, app.cash_movement_kind, numeric, app.expense_category, text), public.void_cash_movement(uuid, text),
  public.report_rejected(uuid, jsonb, text), public.close_rejected(uuid, text), public.refund_order(uuid, text) to authenticated;
