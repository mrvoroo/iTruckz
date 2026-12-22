-- =====================================================================
-- iTruckz — المرحلة 7: المخزون البسيط
-- 3 لـ 10 أصناف بس بتتعدّ. البيع بينزّلها لوحده، والعدّ بيقول ناقص كام. مفيش عمود رصيد: الرصيد = مجموع الدفتر.
-- =====================================================================

-- ---------- 1) الجداول ----------
create type app.stock_move_kind as enum ('purchase', 'sale', 'sale_undo', 'waste', 'count_fix');

create table public.stock_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  unit text not null default 'حبة' check (length(trim(unit)) between 1 and 20),
  pack_size int not null default 1 check (pack_size between 1 and 10000),        -- الكرتون فيه كام
  pack_price numeric(10, 2) check (pack_price between 0 and 1000000),            -- آخر سعر اشترى بيه المدير
  low_at int not null default 0 check (low_at between 0 and 1000000),            -- نبّهني لما يوصل. 0 = لأ
  active boolean not null default true,
  counting_since timestamptz not null default clock_timestamp(),                 -- اتشغّل إمتى: أول عدّ بعدها بداية، مش نقص
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);

-- كل حبة من المنتج (أو الاختيار) بتاخد كام من الصنف. instead_of: الاختيار ده بيشيل الصنف ده من استهلاك المنتج
-- («كبير» ياخد كوب كبير بدل الصغير). من غيرها: زيادة على استهلاك المنتج
create table public.stock_usage (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  item_id uuid not null,
  product_id uuid,
  option_id uuid,
  qty int not null check (qty between 1 and 99),
  instead_of uuid,
  check ((product_id is null) <> (option_id is null)),
  check (instead_of is null or option_id is not null),
  unique (item_id, product_id),
  unique (item_id, option_id),
  foreign key (tenant_id, item_id) references public.stock_items (tenant_id, id),
  foreign key (tenant_id, instead_of) references public.stock_items (tenant_id, id),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id) on delete cascade,
  foreign key (tenant_id, option_id) references public.options (tenant_id, id)
);
create index stock_usage_product_idx on public.stock_usage (tenant_id, product_id);
create index stock_usage_option_idx on public.stock_usage (tenant_id, option_id);

create table public.stock_counts (
  id uuid primary key,                              -- من الجهاز: دوستين = عدّ واحد
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  shift_id uuid,
  by uuid not null references auth.users (id),
  at timestamptz not null,
  unique (tenant_id, id),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id),
  foreign key (tenant_id, shift_id) references public.shifts (tenant_id, id)
);
create index stock_counts_truck_idx on public.stock_counts (tenant_id, truck_id, at desc);
create index stock_counts_shift_idx on public.stock_counts (tenant_id, shift_id);

-- الفرق مش هنا: الفرق = مجموع count_fix بتاع العدّ ده، عشان طلب اترفع متأخر يصلّحه لوحده
create table public.stock_count_lines (
  count_id uuid not null,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  item_id uuid not null,
  counted int not null check (counted between 0 and 100000000),
  first boolean not null,                           -- أول عدّ: بداية، مش نقص
  unit_value numeric(10, 2),                        -- الحبة تبيع بكام وقت العدّ
  primary key (count_id, item_id),
  foreign key (tenant_id, count_id) references public.stock_counts (tenant_id, id),
  foreign key (tenant_id, item_id) references public.stock_items (tenant_id, id)
);
create index stock_count_lines_item_idx on public.stock_count_lines (tenant_id, item_id);

create table public.stock_moves (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  item_id uuid not null,
  kind app.stock_move_kind not null,
  qty int not null check (qty <> 0),                -- + داخل، − طالع
  order_id uuid,
  order_item_id uuid,                               -- من غير FK: السطر ممكن يتشال من الطلب والحركة تفضل
  expense_id uuid,                                  -- زي cash_movements: المصروف ممكن يتمسح والحركة تفضل
  amount numeric(12, 2),
  count_id uuid,
  reverses uuid unique references public.stock_moves (id),
  note text,
  by uuid references auth.users (id),
  at timestamptz not null,                          -- وقت ما البضاعة اتحركت فعلاً
  created_at timestamptz not null default clock_timestamp(),
  check (kind not in ('sale', 'waste') or qty < 0),
  check (kind <> 'sale_undo' or qty > 0),
  check (kind <> 'purchase' or (qty > 0) = (reverses is null)),
  check ((kind = 'count_fix') = (count_id is not null)),
  check (kind not in ('sale', 'sale_undo') or order_item_id is not null),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id),
  foreign key (tenant_id, item_id) references public.stock_items (tenant_id, id),
  foreign key (tenant_id, order_id) references public.orders (tenant_id, id),
  foreign key (tenant_id, count_id) references public.stock_counts (tenant_id, id)
);
create index stock_moves_item_idx on public.stock_moves (tenant_id, truck_id, item_id, at) include (qty, kind);
create index stock_moves_order_idx on public.stock_moves (order_id) where order_id is not null;
create index stock_moves_expense_idx on public.stock_moves (expense_id) where expense_id is not null;
create index stock_moves_count_idx on public.stock_moves (count_id, item_id) where count_id is not null;
create index stock_moves_at_idx on public.stock_moves (tenant_id, at);

create trigger stock_moves_no_change before update or delete on public.stock_moves for each row execute function app.rows_immutable();
create trigger stock_moves_no_truncate before truncate on public.stock_moves for each statement execute function app.rows_immutable();
create trigger stock_counts_no_change before update or delete on public.stock_counts for each row execute function app.rows_immutable();
create trigger stock_counts_no_truncate before truncate on public.stock_counts for each statement execute function app.rows_immutable();
create trigger stock_count_lines_no_change before update or delete on public.stock_count_lines for each row execute function app.rows_immutable();
create trigger stock_count_lines_no_truncate before truncate on public.stock_count_lines for each statement execute function app.rows_immutable();

alter table public.alert_rules
  add column stock_pct numeric(5, 2) not null default 3 check (stock_pct between 0 and 100),   -- نبّهني لو الناقص عدّى النسبة دي من اللي اتباع
  add column stock_units int not null default 3 check (stock_units between 0 and 10000),       -- وعدّى العدد ده كمان
  add column stock_required boolean not null default true;                                     -- وردية اتقفلت من غير عدّ = تنبيه

-- ---------- 2) الصلاحيات ----------
do $$
declare t text;
begin
  foreach t in array array['stock_items', 'stock_usage', 'stock_counts', 'stock_count_lines', 'stock_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
end $$;
-- المندوب: أسامي الأصناف عشان يعدّ. من غير السعر وحد التنبيه. والدفتر والربط والعدّ للمدير بس، وإلا يحسب المتوقع قبل ما يعدّ
grant select (id, tenant_id, name, unit, pack_size, active, sort) on public.stock_items to authenticated;
grant select on public.stock_counts, public.stock_usage, public.stock_count_lines, public.stock_moves to authenticated;
create policy "sellers read" on public.stock_items for select using (app.my_role(tenant_id) in ('owner', 'admin', 'runner'));
create policy "shift staff read" on public.stock_counts for select using (app.can_run_shift(tenant_id, truck_id)); -- اتعدّ ولا لأ، من غير أي رقم
create policy "managers read" on public.stock_usage for select using (app.is_manager(tenant_id));
create policy "managers read" on public.stock_count_lines for select using (app.is_manager(tenant_id));
create policy "managers read" on public.stock_moves for select using (app.is_manager(tenant_id));

-- ---------- 3) الدفتر ----------
-- قفل مخزون العربة لحد آخر العملية. لازم يبقى آخر قفل (بعد الوردية والطلب والعميل)، وإلا deadlock
create or replace function app.stock_lock(p_truck uuid) returns void
language sql volatile security definer set search_path = '' as $$ select pg_advisory_xact_lock(hashtextextended('stock:' || p_truck, 0)) $$;

-- الرصيد = مجموع الدفتر. آخر عدّ + اللي بعده هو نفس المجموع، وأسرع
create or replace function app.stock_balance(p_tenant uuid, p_truck uuid, p_item uuid) returns int
language sql stable security definer set search_path = '' as $$
  with c as (
    select l.counted, k.at from public.stock_counts k join public.stock_count_lines l on l.count_id = k.id and l.item_id = p_item
    where k.tenant_id = p_tenant and k.truck_id = p_truck order by k.at desc limit 1)
  select (coalesce((select counted from c), 0) + coalesce((select sum(m.qty) from public.stock_moves m
    where m.tenant_id = p_tenant and m.truck_id = p_truck and m.item_id = p_item and m.at > coalesce((select at from c), '-infinity')), 0))::int
$$;

-- الحبة بتبيع بكام: أقل سعر لمنتج بياخد الصنف، على عدد اللي بياخده. null = مش مربوط بحاجة
create or replace function app.stock_unit_value(p_tenant uuid, p_item uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select round(min(x.v), 2) from (
    select p.price / u.qty v from public.stock_usage u join public.products p on p.id = u.product_id where u.tenant_id = p_tenant and u.item_id = p_item and p.active
    union all
    select (p.price + o.price) / u.qty from public.stock_usage u join public.options o on o.id = u.option_id and o.active
      join public.product_option_groups g on g.group_id = o.group_id join public.products p on p.id = g.product_id and p.active
    where u.tenant_id = p_tenant and u.item_id = p_item) x
$$;

-- نتيجة كل عدّ: سطر لكل صنف في كل وردية (العدّ اللي اتعاد في نفس الوردية بيتجمع، فغلطة الكتابة بتتصلّح لوحدها).
-- diff بالسالب = ناقص. staff = صاحب الوردية لو الفترة كلها لشخص واحد، وإلا null وpeople فيها كلهم
create or replace function app.stock_gaps(p_tenant uuid, p_truck uuid, p_a timestamptz, p_b timestamptz, p_item uuid default null)
returns table (key text, truck_id uuid, item_id uuid, shift_id uuid, at timestamptz, diff int, used int, value numeric, staff uuid, people uuid[], counted_by uuid)
language sql stable security definer set search_path = '' as $$
  with l as (
    select k.id, k.truck_id, k.shift_id, k.at, k.by, x.item_id, x.unit_value,
      (select max(q.at) from public.stock_counts q join public.stock_count_lines y on y.count_id = q.id and y.item_id = x.item_id
        where q.tenant_id = p_tenant and q.truck_id = k.truck_id and q.at < k.at) since,
      (select coalesce(sum(m.qty), 0) from public.stock_moves m where m.count_id = k.id and m.item_id = x.item_id) diff
    from public.stock_counts k join public.stock_count_lines x on x.count_id = k.id
    where k.tenant_id = p_tenant and k.at >= p_a and k.at < p_b and (p_truck is null or k.truck_id = p_truck) and (p_item is null or x.item_id = p_item) and not x.first
  ),
  g as (
    select coalesce(l.shift_id, l.id) gid, l.truck_id, l.item_id, l.shift_id, max(l.at) at, sum(l.diff)::int diff,
      coalesce(-sum((select sum(m.qty) from public.stock_moves m where m.tenant_id = p_tenant and m.truck_id = l.truck_id and m.item_id = l.item_id and m.at > l.since and m.at <= l.at and m.kind in ('sale', 'sale_undo'))), 0)::int used,
      (array_agg(l.unit_value order by l.at desc))[1] unit_value, (array_agg(l.by order by l.at desc))[1] by
    from l group by 1, 2, 3, 4
  )
  select 'stock:' || g.gid || ':' || g.item_id, g.truck_id, g.item_id, g.shift_id, g.at, g.diff, g.used, round(abs(g.diff) * g.unit_value, 2),
    case when cardinality(s.people) = 1 then s.people[1] end, coalesce(s.people, '{}'), g.by
  from g left join lateral ( -- الورديات اللي حصل فيها الفرق: عدّ طلع مظبوط في أول الوردية بيبرّي اللي قبلها
    select array_agg(distinct z.opened_by) people from l join public.shifts z
      on z.tenant_id = p_tenant and z.truck_id = l.truck_id and z.opened_at < l.at and (z.closed_at is null or z.closed_at > l.since)
    where coalesce(l.shift_id, l.id) = g.gid and l.item_id = g.item_id and l.diff <> 0) s on true
$$;

-- تنبيه النقص لصنف بعد عدّ معيّن: الوردية لوحدها، أو نقص صغير بيتكرر آخر 7 أيام (من غير اللي اتنبّه عليه قبل كده)
create or replace function app.stock_judge(p_count uuid, p_item uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare k public.stock_counts; g record; r public.alert_rules; v_n int; v_used int; v_value numeric; i public.stock_items; v_short int; v_bad boolean; v_week boolean := false; v_from timestamptz;
begin
  select * into k from public.stock_counts x where x.id = p_count;
  r := app.alert_rules_of(k.tenant_id);
  select * into i from public.stock_items x where x.id = p_item;
  v_from := least(k.at, coalesce((select min(x.at) from public.stock_counts x where x.tenant_id = k.tenant_id and x.shift_id = k.shift_id), k.at));
  -- الوردية دي، وأي وردية بعدها اتحسبت مع أسبوعها
  for g in select * from app.stock_gaps(k.tenant_id, k.truck_id, v_from, 'infinity', p_item) z where z.at < k.at + interval '8 days' order by z.at loop
    v_short := -g.diff;
    v_bad := v_short > r.stock_units and v_short * 100 > r.stock_pct * g.used;
    v_week := false; v_n := v_short; v_used := g.used; v_value := g.value;
    if not v_bad and v_short > 0 then
      select -sum(z.diff) short, sum(z.used) used, sum(-sign(z.diff) * z.value) value into v_n, v_used, v_value
      from app.stock_gaps(k.tenant_id, k.truck_id, g.at - interval '7 days', g.at + interval '1 microsecond', p_item) z
      where z.key = g.key or not exists (select 1 from public.alerts a where a.tenant_id = k.tenant_id and a.truck_id = k.truck_id and a.kind = 'stock_short' and a.data ->> 'item_id' = p_item::text and a.resolved_at is null
        and (a.key = z.key or (a.data ->> 'week' = 'true' and (a.data ->> 'at')::timestamptz between z.at and g.at)));
      v_week := v_n > r.stock_units and v_n * 100 > r.stock_pct * v_used;
    end if;
    if v_bad or v_week then
      perform app.raise_alert(k.tenant_id, g.truck_id, 'stock_short', 'bad', g.staff, g.key, jsonb_build_object('shift_id', g.shift_id, 'item_id', p_item, 'name', i.name, 'unit', i.unit,
        'short', v_n, 'used', v_used, 'value', round(v_value),
        'week', v_week, 'at', g.at, 'people', g.people, 'counted_by', g.counted_by));
      update public.alerts a set resolved_at = null where a.tenant_id = k.tenant_id and a.key = g.key and a.resolved_at is not null;
    else
      update public.alerts a set resolved_at = now() where a.tenant_id = k.tenant_id and a.key = g.key and a.resolved_at is null;
    end if;
  end loop;
end $$;

-- «قرب يخلص»: مرة لكل شراء أو عدّ. p_clear: اتزوّد أو اتعدّ، فالقديم يتقفل الأول
create or replace function app.stock_low(p_tenant uuid, p_truck uuid, p_item uuid, p_clear boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare i public.stock_items; v_bal int;
begin
  select * into i from public.stock_items x where x.id = p_item;
  if p_clear then
    update public.alerts a set resolved_at = now() where a.tenant_id = p_tenant and a.truck_id = p_truck and a.kind = 'stock_low' and a.data ->> 'item_id' = p_item::text and a.resolved_at is null;
  end if;
  if i.low_at = 0 or not i.active then return; end if;
  v_bal := app.stock_balance(p_tenant, p_truck, p_item);
  if v_bal > i.low_at then return; end if;
  perform app.raise_alert(p_tenant, p_truck, 'stock_low', 'warn', null, format('low:%s:%s:%s:%s', p_truck, p_item,
      (select k.id from public.stock_counts k join public.stock_count_lines l on l.count_id = k.id and l.item_id = p_item where k.tenant_id = p_tenant and k.truck_id = p_truck order by k.at desc limit 1),
      (select m.id from public.stock_moves m where m.tenant_id = p_tenant and m.truck_id = p_truck and m.item_id = p_item and m.kind = 'purchase' order by m.at desc, m.created_at desc limit 1)),
    jsonb_build_object('item_id', p_item, 'name', i.name, 'unit', i.unit, 'left', greatest(v_bal, 0)), false);
end $$;

-- أي سطر في الدفتر بيدخل من هنا، والقفل متاخد. حركة وقتها قبل عدّ اتعمل خلاص: العدّ ده كان شايف البضاعة نفسها، ففرقه يتصلّح
create or replace function app.stock_put(m public.stock_moves) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare c record;
begin
  m.id := coalesce(m.id, gen_random_uuid());
  m.created_at := clock_timestamp();
  insert into public.stock_moves select m.*;
  select k.id, k.at into c from public.stock_counts k join public.stock_count_lines l on l.count_id = k.id and l.item_id = m.item_id
  where k.tenant_id = m.tenant_id and k.truck_id = m.truck_id and k.at >= m.at order by k.at limit 1;
  if found then
    insert into public.stock_moves (tenant_id, truck_id, item_id, kind, qty, count_id, by, at) values (m.tenant_id, m.truck_id, m.item_id, 'count_fix', -m.qty, c.id, m."by", c.at);
    perform app.stock_judge(c.id, m.item_id);
  end if;
  return m.id;
end $$;

-- ---------- 4) البيع ----------
-- أصناف الطلب (أو p_items منها) تنزل من المخزون. الكمية بتتحسب دلوقتي وتتحفظ: تغيير الربط ما يغيّرش القديم. والناقص ما يوقفش البيع
create or replace function app.stock_out(o public.orders, p_items uuid[], p_at timestamptz) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare x record; v_items uuid[] := '{}'; v uuid; v_at timestamptz;
begin
  if not exists (select 1 from public.stock_items i where i.tenant_id = o.tenant_id and i.active) then return; end if;
  perform app.stock_lock(o.truck_id);
  v_at := coalesce(p_at, clock_timestamp());
  for x in
    with li as (select i.id, i.product_id, i.qty from public.order_items i where i.tenant_id = o.tenant_id and i.order_id = o.id and (p_items is null or i.id = any (p_items))),
    op as (select li.id, u.item_id, u.qty, u.instead_of from li join public.order_item_options q on q.order_item_id = li.id join public.stock_usage u on u.tenant_id = o.tenant_id and u.option_id = q.option_id),
    us as (
      select li.id, u.item_id, u.qty from li join public.stock_usage u on u.tenant_id = o.tenant_id and u.product_id = li.product_id
      where not exists (select 1 from op where op.id = li.id and op.instead_of = u.item_id)
      union all select op.id, op.item_id, op.qty from op)
    select li.id, us.item_id, li.qty * sum(us.qty)::int n from li join us on us.id = li.id join public.stock_items i on i.id = us.item_id and i.active group by li.id, li.qty, us.item_id order by us.item_id, li.id
  loop
    perform app.stock_put(jsonb_populate_record(null::public.stock_moves, jsonb_build_object('tenant_id', o.tenant_id, 'truck_id', o.truck_id, 'item_id', x.item_id, 'kind', 'sale', 'qty', -x.n,
      'order_id', o.id, 'order_item_id', x.id, 'by', auth.uid(), 'at', v_at)));
    if x.item_id <> all (v_items) then v_items := v_items || x.item_id; end if;
  end loop;
  foreach v in array v_items loop perform app.stock_low(o.tenant_id, o.truck_id, v, false); end loop;
end $$;

-- سطر من الطلب قلّ من from لـ to. قبل التجهيز البضاعة ترجع، وبعده هدر باسم اللي عملها
create or replace function app.stock_back(o public.orders, p_lines jsonb, p_wasted boolean, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare l record; x record; v_n int; v_m jsonb;
begin
  if not exists (select 1 from public.stock_moves m where m.order_id = o.id) then return; end if;
  perform app.stock_lock(o.truck_id);
  for l in select (v ->> 'id')::uuid id, (v ->> 'from')::int was, (v ->> 'to')::int now from jsonb_array_elements(p_lines) with ordinality z(v, k) order by k loop
    for x in select m.item_id, -sum(m.qty)::int n from public.stock_moves m where m.order_id = o.id and m.order_item_id = l.id and m.kind in ('sale', 'sale_undo') group by 1 having sum(m.qty) < 0 order by 1 loop
      v_n := x.n / l.was * (l.was - l.now); -- الكمية لكل حبة عدد صحيح دايماً
      v_m := jsonb_build_object('tenant_id', o.tenant_id, 'truck_id', o.truck_id, 'item_id', x.item_id, 'order_id', o.id, 'order_item_id', l.id, 'note', p_reason, 'by', auth.uid(), 'at', clock_timestamp());
      perform app.stock_put(jsonb_populate_record(null::public.stock_moves, v_m || jsonb_build_object('kind', 'sale_undo', 'qty', v_n)));
      if p_wasted then perform app.stock_put(jsonb_populate_record(null::public.stock_moves, v_m || jsonb_build_object('kind', 'waste', 'qty', -v_n))); end if;
    end loop;
  end loop;
end $$;

-- ---------- 5) الأصناف والربط ----------
-- p_item: {id, name, unit, pack_size, pack_price, low_at, usage: [{product_id | option_id, qty, instead_of}]}. usage بيستبدل الربط كله
create or replace function public.save_stock_item(p_tenant uuid, p_item jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_old public.stock_items; v_new public.stock_items; u jsonb; v_was jsonb; v_now jsonb;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.tenants t where t.id = p_tenant for no key update; -- مديرين بيضيفوا سوا ما يعدّوش الحد
  if p_item ->> 'id' is not null then
    select * into v_old from public.stock_items x where x.tenant_id = p_tenant and x.id = (p_item ->> 'id')::uuid;
    if not found then raise exception 'stock_item_unknown'; end if;
  elsif (select count(*) from public.stock_items x where x.tenant_id = p_tenant and x.active) >= 10 then raise exception 'stock_limit';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) - array['id', 'tenant_id'] order by x.product_id, x.option_id), '[]') into v_was from public.stock_usage x where x.item_id = v_old.id;
  begin
    if v_old.id is null then
      insert into public.stock_items (tenant_id, name, unit, pack_size, pack_price, low_at, sort)
      values (p_tenant, trim(p_item ->> 'name'), coalesce(nullif(trim(coalesce(p_item ->> 'unit', '')), ''), 'حبة'), coalesce((p_item ->> 'pack_size')::int, 1), nullif(p_item ->> 'pack_price', '')::numeric,
        coalesce((p_item ->> 'low_at')::int, 0), (select coalesce(max(x.sort), 0) + 1 from public.stock_items x where x.tenant_id = p_tenant)) returning * into v_new;
    else
      update public.stock_items x set name = trim(p_item ->> 'name'), unit = coalesce(nullif(trim(coalesce(p_item ->> 'unit', '')), ''), 'حبة'), pack_size = coalesce((p_item ->> 'pack_size')::int, 1),
        pack_price = nullif(p_item ->> 'pack_price', '')::numeric, low_at = coalesce((p_item ->> 'low_at')::int, 0)
      where x.id = v_old.id returning * into v_new;
    end if;
  exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'stock_item_invalid';
  end;
  if jsonb_typeof(p_item -> 'usage') is distinct from 'array' or jsonb_array_length(p_item -> 'usage') not between 1 and 500 then raise exception 'stock_usage_invalid'; end if; -- من غير ربط كل اللي يتباع هيبان ناقص
  delete from public.stock_usage x where x.item_id = v_new.id;
  begin
    for u in select * from jsonb_array_elements(p_item -> 'usage') loop
      insert into public.stock_usage (tenant_id, item_id, product_id, option_id, qty, instead_of)
      values (p_tenant, v_new.id, nullif(u ->> 'product_id', '')::uuid, nullif(u ->> 'option_id', '')::uuid, (u ->> 'qty')::int, nullif(u ->> 'instead_of', '')::uuid);
    end loop;
  exception when check_violation or not_null_violation or foreign_key_violation or unique_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'stock_usage_invalid';
  end;
  select coalesce(jsonb_agg(to_jsonb(x) - array['id', 'tenant_id'] order by x.product_id, x.option_id), '[]') into v_now from public.stock_usage x where x.item_id = v_new.id;
  if v_old.id is null or to_jsonb(v_old) <> to_jsonb(v_new) or v_was <> v_now then
    insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data) values (p_tenant, auth.uid(), case when v_old.id is null then 'insert' else 'update' end, 'stock_items', v_new.id::text,
      jsonb_build_object('old', to_jsonb(v_old) || jsonb_build_object('usage', v_was), 'new', to_jsonb(v_new) || jsonb_build_object('usage', v_now)));
  end if;
  -- تقليل الربط بيخبّي نقص: المالك يعرف لو أدمن غيّره
  if v_old.id is not null and v_was <> v_now and not app.is_owner(p_tenant) then
    perform app.raise_alert(p_tenant, null, 'stock_changed', 'warn', auth.uid(), 'stock_changed:' || gen_random_uuid(), jsonb_build_object('item_id', v_new.id, 'name', v_new.name, 'what', 'usage'));
  end if;
  return v_new.id;
end $$;

-- وقّف العدّ أو رجّعه. الرجوع بداية جديدة: اللي حصل وهو واقف مش محسوب
create or replace function public.set_stock_active(p_item uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.stock_items;
begin
  select * into i from public.stock_items x where x.id = p_item;
  if not found or p_active is null or not app.is_manager(i.tenant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.tenants t where t.id = i.tenant_id for no key update;
  select * into i from public.stock_items x where x.id = p_item;
  if i.active = p_active then return; end if;
  if p_active and (select count(*) from public.stock_items x where x.tenant_id = i.tenant_id and x.active) >= 10 then raise exception 'stock_limit'; end if;
  update public.stock_items x set active = p_active, counting_since = case when p_active then clock_timestamp() else x.counting_since end where x.id = p_item;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data) values (i.tenant_id, auth.uid(), case when p_active then 'resume' else 'pause' end, 'stock_items', p_item::text, jsonb_build_object('name', i.name));
  if not app.is_owner(i.tenant_id) then
    perform app.raise_alert(i.tenant_id, null, 'stock_changed', 'warn', auth.uid(), 'stock_changed:' || gen_random_uuid(), jsonb_build_object('item_id', p_item, 'name', i.name, 'what', case when p_active then 'resume' else 'pause' end));
  end if;
end $$;

-- ---------- 6) الشراء والهدر ----------
-- مصروف «مستلزمات» وحركة مخزون مع بعض. من الدرج: نفس قواعد مصروف الدرج وتنبيهاته. من غير الدرج: للمدير بس
create or replace function public.buy_stock(p_id uuid, p_truck uuid, p_item uuid, p_packs int, p_amount numeric, p_drawer boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.stock_items; v_exp uuid; v_shift uuid; v_note text; v_qty int; v_was numeric;
begin
  select * into i from public.stock_items x where x.id = p_item;
  if not found or not app.can_run_shift(i.tenant_id, p_truck) or (not coalesce(p_drawer, false) and not app.is_manager(i.tenant_id)) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_id is null or p_packs is null or p_packs not between 1 and 10000 or not i.active then raise exception 'stock_qty_invalid'; end if;
  if p_amount is null or p_amount = 'NaN' or p_amount <= 0 or p_amount > 1000000 or p_amount <> round(p_amount, 2) then raise exception 'invalid_amount'; end if;
  if p_drawer then -- الوردية قبل المخزون (ترتيب القفل)
    select s.id into v_shift from public.shifts s where s.tenant_id = i.tenant_id and s.truck_id = p_truck and s.closed_at is null for update;
  end if;
  perform app.stock_lock(p_truck);
  if exists (select 1 from public.stock_moves m where m.id = p_id and m.tenant_id = i.tenant_id and m.kind = 'purchase' and m.item_id = p_item) then return jsonb_build_object('id', p_id); end if; -- دوستين
  if p_drawer and v_shift is null then raise exception 'shift_required'; end if;
  v_qty := p_packs * i.pack_size;
  v_note := left(concat_ws(' · ', format('%s %s %s', v_qty, i.unit, i.name), nullif(trim(coalesce(p_note, '')), '')), 200);
  if p_drawer then
    v_exp := (public.add_cash_movement(v_shift, 'expense', p_amount, 'supplies', v_note)).expense_id;
  else
    insert into public.expenses (tenant_id, truck_id, category, amount, note, created_by) values (i.tenant_id, p_truck, 'supplies', p_amount, v_note, auth.uid()) returning id into v_exp;
  end if;
  perform app.stock_put(jsonb_populate_record(null::public.stock_moves, jsonb_build_object('id', p_id, 'tenant_id', i.tenant_id, 'truck_id', p_truck, 'item_id', p_item, 'kind', 'purchase', 'qty', v_qty,
    'expense_id', v_exp, 'amount', p_amount, 'note', nullif(trim(coalesce(p_note, '')), ''), 'by', auth.uid(), 'at', clock_timestamp())));
  v_was := i.pack_price;
  if app.is_manager(i.tenant_id) then update public.stock_items x set pack_price = round(p_amount / p_packs, 2) where x.id = p_item; end if;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (i.tenant_id, auth.uid(), 'purchase', 'stock', p_id::text, jsonb_build_object('name', i.name, 'unit', i.unit, 'qty', v_qty, 'packs', p_packs, 'amount', p_amount, 'drawer', coalesce(p_drawer, false), 'was_pack_price', v_was));
  perform app.stock_low(i.tenant_id, p_truck, p_item, true);
  return jsonb_build_object('id', p_id);
end $$;

-- المصروف اتمسح (أو اتراجع عنه من الوردية): حركة عكسية بوقت الشراء نفسه، فأي عدّ بعده يتصلّح
create or replace function app.expense_stock_undo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.stock_moves; v_name text;
begin
  if not exists (select 1 from public.tenants t where t.id = old.tenant_id) then return old; end if;
  select * into m from public.stock_moves x where x.expense_id = old.id and x.reverses is null;
  if not found then return old; end if;
  perform app.stock_lock(m.truck_id);
  if exists (select 1 from public.stock_moves x where x.reverses = m.id) then return old; end if;
  perform app.stock_put(jsonb_populate_record(null::public.stock_moves, jsonb_build_object('tenant_id', m.tenant_id, 'truck_id', m.truck_id, 'item_id', m.item_id, 'kind', 'purchase', 'qty', -m.qty,
    'expense_id', m.expense_id, 'amount', -m.amount, 'reverses', m.id, 'by', auth.uid(), 'at', m.at)));
  select i.name into v_name from public.stock_items i where i.id = m.item_id;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (m.tenant_id, auth.uid(), 'purchase_undo', 'stock', m.id::text, jsonb_build_object('name', v_name, 'qty', m.qty, 'amount', m.amount));
  -- مسح شراء بيغطّي نقص بنفس الكمية: المالك يعرف
  if not app.is_owner(m.tenant_id) then
    perform app.raise_alert(m.tenant_id, m.truck_id, 'stock_changed', 'bad', auth.uid(), 'stock_undo:' || m.id, jsonb_build_object('item_id', m.item_id, 'name', v_name, 'what', 'purchase_undo', 'qty', m.qty, 'amount', m.amount));
  end if;
  perform app.stock_low(m.tenant_id, m.truck_id, m.item_id, false);
  return old;
end $$;
create trigger expenses_stock_undo after delete on public.expenses for each row execute function app.expense_stock_undo();

-- مصروف الشراء ما يتنقلش لعربة تانية ولا يتغيّر مبلغه: امسحه وسجّله من جديد
create or replace function app.expense_stock_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.truck_id, new.amount, new.category) is distinct from (old.truck_id, old.amount, old.category) and exists (select 1 from public.stock_moves m where m.expense_id = old.id) then
    raise exception 'stock_expense_locked' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger expenses_stock_guard before update on public.expenses for each row execute function app.expense_stock_guard();

create or replace function public.waste_stock(p_id uuid, p_truck uuid, p_item uuid, p_qty int, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.stock_items; v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200); r public.alert_rules; v_waste int; v_used int;
begin
  select * into i from public.stock_items x where x.id = p_item;
  if not found or not app.can_run_shift(i.tenant_id, p_truck) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_id is null or p_qty is null or p_qty not between 1 and 100000 or not i.active then raise exception 'stock_qty_invalid'; end if;
  if v_reason is null then raise exception 'reason_required'; end if;
  perform app.stock_lock(p_truck);
  if exists (select 1 from public.stock_moves m where m.id = p_id and m.tenant_id = i.tenant_id and m.kind = 'waste' and m.item_id = p_item) then return jsonb_build_object('id', p_id); end if;
  perform app.stock_put(jsonb_populate_record(null::public.stock_moves, jsonb_build_object('id', p_id, 'tenant_id', i.tenant_id, 'truck_id', p_truck, 'item_id', p_item, 'kind', 'waste', 'qty', -p_qty,
    'note', v_reason, 'by', auth.uid(), 'at', clock_timestamp())));
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (i.tenant_id, auth.uid(), 'waste', 'stock', p_id::text, jsonb_build_object('name', i.name, 'unit', i.unit, 'qty', p_qty, 'reason', v_reason));
  -- هدر كتير من نفس الشخص في أسبوع: ممكن يكون بيغطّي بيع ما اتسجلش
  if not app.is_owner(i.tenant_id) then
    r := app.alert_rules_of(i.tenant_id);
    select coalesce(-sum(m.qty) filter (where m.kind = 'waste' and m.order_id is null and m.by = auth.uid()), 0), coalesce(-sum(m.qty) filter (where m.kind in ('sale', 'sale_undo')), 0) into v_waste, v_used
    from public.stock_moves m where m.tenant_id = i.tenant_id and m.truck_id = p_truck and m.item_id = p_item and m.at > now() - interval '7 days';
    if v_waste > r.stock_units and v_waste * 100 > r.stock_pct * v_used then
      perform app.raise_alert(i.tenant_id, p_truck, 'stock_waste', 'warn', auth.uid(), format('waste:%s:%s:%s', auth.uid(), p_item, app.business_day(i.tenant_id, now())),
        jsonb_build_object('item_id', p_item, 'name', i.name, 'unit', i.unit, 'qty', v_waste, 'used', v_used, 'reason', v_reason));
    end if;
  end if;
  perform app.stock_low(i.tenant_id, p_truck, p_item, false);
  return jsonb_build_object('id', p_id);
end $$;

-- ---------- 7) العدّ ----------
-- p_lines: [{item_id, packs, units}] لكل الأصناف الشغالة. الرد ما فيهوش أي رقم: اللي بيعدّ ما يعرفش المتوقع ولا الفرق، حتى المدير
create or replace function public.count_stock(p_id uuid, p_truck uuid, p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; s public.shifts; v_at timestamptz; l record; v_bal int; v_first boolean; v_prev record;
begin
  select k.tenant_id into v_t from public.trucks k where k.id = p_truck;
  if v_t is null or not app.can_run_shift(v_t, p_truck) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_id is null or jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'stock_count_incomplete'; end if;
  -- الوردية المفتوحة، أو آخر واحدة اتقفلت. قفلها قبل المخزون (ترتيب القفل)
  select * into s from public.shifts x where x.tenant_id = v_t and x.truck_id = p_truck order by x.closed_at is not null, x.closed_at desc limit 1 for key share;
  perform app.stock_lock(p_truck);
  if exists (select 1 from public.stock_counts x where x.id = p_id and x.tenant_id = v_t) then return jsonb_build_object('id', p_id); end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x where coalesce((x ->> 'packs')::numeric, 0) not between 0 and 10000 or coalesce((x ->> 'units')::numeric, 0) not between 0 and 1000000
      or (nullif(x ->> 'packs', '') is null and nullif(x ->> 'units', '') is null)) then raise exception 'stock_qty_invalid'; end if;
  -- كل الأصناف الشغالة، وكل واحد مرة: صنف مش مكتوب = نقص مستخبّي
  if jsonb_array_length(p_lines) = 0 or (select array_agg(x ->> 'item_id' order by x ->> 'item_id') from jsonb_array_elements(p_lines) x)
     is distinct from (select array_agg(i.id::text order by i.id::text) from public.stock_items i where i.tenant_id = v_t and i.active) then raise exception 'stock_count_incomplete'; end if;

  v_at := clock_timestamp();
  insert into public.stock_counts (id, tenant_id, truck_id, shift_id, by, at) values (p_id, v_t, p_truck, s.id, auth.uid(), v_at);
  for l in
    select i.id, i.counting_since, (coalesce((x ->> 'packs')::int, 0) * i.pack_size + coalesce((x ->> 'units')::int, 0)) counted
    from jsonb_array_elements(p_lines) x join public.stock_items i on i.tenant_id = v_t and i.id = (x ->> 'item_id')::uuid order by i.id
  loop
    v_bal := app.stock_balance(v_t, p_truck, l.id);
    select k.at, y.first into v_prev from public.stock_counts k join public.stock_count_lines y on y.count_id = k.id and y.item_id = l.id
    where k.tenant_id = v_t and k.truck_id = p_truck and k.at >= l.counting_since order by k.at desc limit 1;
    -- أول عدّ، أو تصليح أول عدّ في نفس النص ساعة
    v_first := not found or (v_prev.first and v_prev.at > v_at - interval '30 minutes');
    insert into public.stock_count_lines (count_id, tenant_id, item_id, counted, first, unit_value) values (p_id, v_t, l.id, l.counted, v_first, app.stock_unit_value(v_t, l.id));
    if l.counted <> v_bal then
      insert into public.stock_moves (tenant_id, truck_id, item_id, kind, qty, count_id, by, at) values (v_t, p_truck, l.id, 'count_fix', l.counted - v_bal, p_id, auth.uid(), v_at);
    end if;
    if not v_first then perform app.stock_judge(p_id, l.id); end if;
    perform app.stock_low(v_t, p_truck, l.id, true);
  end loop;
  update public.alerts a set resolved_at = now() where a.tenant_id = v_t and a.key = 'uncounted:' || s.id and a.resolved_at is null;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data) values (v_t, auth.uid(), 'count', 'stock', p_id::text,
    jsonb_build_object('shift_id', s.id, 'items', (select jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'counted', y.counted) order by i.sort) from public.stock_count_lines y join public.stock_items i on i.id = y.item_id where y.count_id = p_id)));
  return jsonb_build_object('id', p_id);
end $$;

-- ---------- 8) شاشة المالك ----------
-- المنتجات والإضافات اللي بتنقص بضاعة وتكلفتها صفر: شراء بضاعتها ما بيبانش في الصافي خالص، فلازم المالك يعرف
create or replace function app.stock_no_cost(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct x.name), '[]') from (
    select p.name from public.stock_usage u join public.stock_items i on i.id = u.item_id and i.active join public.products p on p.id = u.product_id
    where u.tenant_id = p_tenant and p.active and coalesce(p.cost, 0) = 0
    union all
    select o.name from public.stock_usage u join public.stock_items i on i.id = u.item_id and i.active join public.options o on o.id = u.option_id
    where u.tenant_id = p_tenant and u.instead_of is null and o.active and coalesce(o.cost, 0) = 0) x
$$;

create or replace function public.stock_overview(p_tenant uuid, p_truck uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg((to_jsonb(i) - array['tenant_id', 'created_at', 'sort']) || jsonb_build_object(
        'balance', app.stock_balance(p_tenant, p_truck, i.id), 'value', app.stock_unit_value(p_tenant, i.id),
        'counted_at', (select max(k.at) from public.stock_counts k join public.stock_count_lines l on l.count_id = k.id and l.item_id = i.id where k.tenant_id = p_tenant and k.truck_id = p_truck and k.at >= i.counting_since),
        'usage', (select coalesce(jsonb_agg(jsonb_build_object('product_id', u.product_id, 'option_id', u.option_id, 'qty', u.qty, 'instead_of', u.instead_of)), '[]') from public.stock_usage u where u.item_id = i.id)
      ) order by i.active desc, i.sort), '[]') from public.stock_items i where i.tenant_id = p_tenant),
    'no_cost', app.stock_no_cost(p_tenant),
    'gaps', (select coalesce(jsonb_agg(to_jsonb(g) order by g.at desc, g.name), '[]') from (
      select z.at, i.name, i.unit, z.diff, z.value, z.staff, z.people from app.stock_gaps(p_tenant, p_truck, now() - interval '30 days', 'infinity') z join public.stock_items i on i.id = z.item_id
      where z.diff <> 0 order by z.at desc limit 20) g),
    'moves', (select coalesce(jsonb_agg(to_jsonb(g) order by g.at desc), '[]') from (
      select m.id, m.kind, m.at, i.name, i.unit, m.qty, m.amount, m.note, m.by, m.order_id is not null from_order, m.reverses is not null undo from public.stock_moves m join public.stock_items i on i.id = m.item_id
      where m.tenant_id = p_tenant and m.truck_id = p_truck and m.kind in ('purchase', 'waste') and m.at > now() - interval '30 days' order by m.at desc limit 20) g));
end $$;

-- «كيف شغل الموظفين؟»: النقص والهدر المسجّل. لوحده، ومش داخل في الصافي (التكلفة محسوبة من البيع).
-- هدر الطلبات (waste_orders) محسوب بفلوسه في تقرير الأرباح، فمش على حساب موظف هنا. null = الميزة مش شغالة
create or replace function public.stock_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz; k public.alert_rules;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  if not exists (select 1 from public.stock_items i where i.tenant_id = p_tenant) then return null; end if;
  v_a := app.day_start(p_tenant, p_from); v_b := app.day_start(p_tenant, p_to + 1); k := app.alert_rules_of(p_tenant);
  with g as materialized (select * from app.stock_gaps(p_tenant, p_truck, v_a, v_b)),
  mv as materialized (
    select m.item_id, m.by, coalesce(sum(m.qty) filter (where m.kind = 'purchase'), 0) bought, coalesce(sum(m.amount) filter (where m.kind = 'purchase'), 0) bought_amount,
      coalesce(-sum(m.qty) filter (where m.kind in ('sale', 'sale_undo')), 0) sold, coalesce(-sum(m.qty) filter (where m.kind = 'waste' and m.order_id is null), 0) waste,
      coalesce(-sum(m.qty) filter (where m.kind = 'waste' and m.order_id is not null), 0) waste_orders
    from public.stock_moves m where m.tenant_id = p_tenant and m.at >= v_a and m.at < v_b and (p_truck is null or m.truck_id = p_truck) and m.kind <> 'count_fix' group by 1, 2
  ),
  it as (
    select i.id, i.name, i.unit, i.sort, sum(coalesce(x.bought, 0)) bought, sum(coalesce(x.bought_amount, 0)) bought_amount, sum(coalesce(x.sold, 0)) sold, sum(coalesce(x.waste, 0)) waste, sum(coalesce(x.waste_orders, 0)) waste_orders,
      (select coalesce(-sum(g.diff) filter (where g.diff < 0), 0) from g where g.item_id = i.id) short, (select coalesce(sum(g.diff) filter (where g.diff > 0), 0) from g where g.item_id = i.id) extra,
      (select coalesce(sum(g.value) filter (where g.diff < 0), 0) from g where g.item_id = i.id) value
    from public.stock_items i left join mv x on x.item_id = i.id where i.tenant_id = p_tenant group by i.id
  ),
  z as (
    select g.staff uid, g.item_id, -sum(g.diff) short, coalesce(sum(g.value), 0) value, 0::numeric waste from g where g.diff < 0 group by 1, 2
    union all select mv.by, mv.item_id, 0, 0, mv.waste from mv where mv.waste > 0
  ),
  s as (select uid, item_id, sum(short) short, sum(value) value, sum(waste) waste from z group by 1, 2)
  select jsonb_build_object(
    'items', (select coalesce(jsonb_agg(to_jsonb(it) - 'sort' order by it.sort), '[]') from it where it.bought <> 0 or it.sold <> 0 or it.waste <> 0 or it.waste_orders <> 0 or it.short <> 0 or it.extra <> 0),
    'staff', (select coalesce(jsonb_agg(to_jsonb(q) order by q.value desc, q.waste desc), '[]') from (
      select s.uid, m.display_name as name, sum(s.short) short, sum(s.value) value, sum(s.waste) waste,
        bool_or(s.waste > k.stock_units and s.waste * 100 > k.stock_pct * it.sold) waste_flag,
        jsonb_agg(jsonb_build_object('name', it.name, 'unit', it.unit, 'short', s.short, 'value', s.value, 'waste', s.waste) order by s.value desc, s.waste desc) items
      from s join it on it.id = s.item_id left join public.memberships m on m.tenant_id = p_tenant and m.user_id = s.uid group by s.uid, m.display_name) q)) into r;
  return r;
end $$;

-- ---------- 9) دوال قديمة اتزوّد فيها سطر ----------
-- جديد: البيع بينزّل المخزون. آخر حاجة، عشان قفل المخزون يبقى آخر قفل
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
  v_priced jsonb;
  v_sub numeric(12, 2);
  v_total numeric(12, 2);
  v_cost numeric(12, 2);
  v_old jsonb;
  v_disc public.order_discounts;
  v_free boolean;
  v_expired boolean;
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

  -- الاشتراك وقت البيع، مش وقت الرفع: اللي اتباع بدون نت قبل ما يخلص يتقبل. أقدم من 24 ساعة وقته = وقت الرفع، فما يفتحش باب بيع بعد الانتهاء
  if not app.tenant_active(p_tenant, case when v_offline then v_at else now() end) then raise exception 'subscription_inactive' using errcode = '42501'; end if;
  v_expired := not app.tenant_active(p_tenant);

  if jsonb_array_length(coalesce(p_order -> 'items', '[]'::jsonb)) = 0 then raise exception 'empty_order'; end if;

  -- الأسعار والتكلفة من السيرفر (مو من الجهاز): اللي كان ساري وقت ما الجهاز نزّل المنيو
  if v_menu is not null and v_menu not between now() - interval '24 hours' and now() then v_menu := null; end if;
  v_priced := app.price_items(p_tenant, p_order -> 'items', v_menu, v_offline, case when v_offline then v_day else app.business_day(p_tenant, now()) end);
  v_sub := (v_priced ->> 'subtotal')::numeric;
  v_cost := (v_priced ->> 'cost')::numeric;
  v_old := v_priced -> 'old';
  if jsonb_typeof(p_order -> 'discount') = 'object' then v_disc := app.check_discount(p_tenant, v_id, v_sub, p_order -> 'discount', v_offline); end if;
  v_total := v_sub - coalesce(v_disc.amount, 0);
  v_free := v_total = 0 and v_disc.order_id is not null; -- مجاني: مدفوع من غير أي سطر في الدفتر

  -- الدفع: parts، أو paid + payment_method القديم
  if v_free then
    null;
  elsif jsonb_typeof(p_order -> 'parts') = 'array' and jsonb_array_length(p_order -> 'parts') > 0 then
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
                             payment_status, payment_method, bank_account_id, subtotal, discount_amount, total, cost_total, client_total, vat_rate, vat_amount,
                             created_by, device_created_at, paid_at, device_id, device_seq)
  values (v_id, p_tenant, v_truck, v_num, v_day, v_customer, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', ''),
          v_plate, v_phone, nullif(p_order ->> 'note', ''),
          case when v_parts is null and not v_free then 'unpaid' else 'paid' end::app.payment_status,
          coalesce(v_parts -> 0 ->> 'method', 'later')::app.payment_method, (v_parts -> 0 ->> 'bank_account_id')::uuid,
          v_sub, coalesce(v_disc.amount, 0), v_total, v_cost, v_client, v_vat.rate, v_vat.amount, auth.uid(), v_device, case when v_parts is not null or v_free then v_at end, v_dev, v_seq)
  returning * into v_order;

  perform app.insert_items(p_tenant, v_id, v_priced -> 'items', null);
  if v_disc.order_id is not null then insert into public.order_discounts select v_disc.*; end if;

  if v_parts is not null then perform app.write_sale(v_order, v_parts, v_at, v_shift); end if;

  if v_customer is not null then
    update public.customers c set orders_count = c.orders_count + 1, last_order_at = greatest(c.last_order_at, v_at),
      total_paid = c.total_paid + case when v_parts is not null then v_order.total else 0 end
    where c.id = v_customer;
  end if;

  if v_real < now() - interval '24 hours' or v_expired then
    perform app.log_order(p_tenant, v_id, 'late_upload', jsonb_build_object('device_at', v_device, 'counted_at', v_at, 'total', v_total, 'paid', v_parts is not null, 'after_expiry', v_expired));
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
  if v_priced -> 'flags' <> '[]' then perform app.log_order(p_tenant, v_id, 'old_menu', jsonb_build_object('menu_at', v_menu, 'items', v_priced -> 'flags')); end if;
  if v_priced -> 'sold_out' <> '[]' then perform app.log_order(p_tenant, v_id, 'sold_out_late', jsonb_build_object('items', v_priced -> 'sold_out')); end if;
  if v_disc.order_id is not null then perform app.after_discount(v_order, v_disc); end if;
  if v_client <> v_total then
    perform app.log_order(p_tenant, v_id, 'price_mismatch', jsonb_build_object('client_total', v_client, 'total', v_total));
  end if;
  perform app.stock_out(v_order, null, v_at);
  return app.mask_order(v_order);
end $$;

-- جديد: الصنف اللي اتشال بيرجع المخزون (أو هدر)، والجديد بينزل
create or replace function public.edit_order(p_order uuid, p_items jsonb, p_reason text default null) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; i public.order_items; it jsonb; v_priced jsonb; v_vat record;
  v_new jsonb := '[]'; v_added jsonb := '[]'; v_removed jsonb := '[]'; v_back jsonb := '[]'; v_qty int; v_id uuid; v_prep boolean; v_sub numeric(12, 2); v_cost numeric(12, 2); v_off numeric(12, 2); v_was numeric;
  v_now timestamptz := clock_timestamp(); v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200);
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.payment_status <> 'unpaid' then raise exception 'already_paid'; end if;
  if o.status in ('delivered', 'cancelled') then raise exception 'order_closed'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'invalid_item'; end if;
  v_prep := coalesce(o.preparing_at, o.ready_at) is not null or o.status in ('preparing', 'ready');
  v_was := o.total;

  for it in select * from jsonb_array_elements(p_items) loop
    if it ? 'item_id' then
      select * into i from public.order_items x where x.id = (it ->> 'item_id')::uuid and x.order_id = p_order;
      if not found then
        if exists (select 1 from public.order_removals y where y.item_id = (it ->> 'item_id')::uuid and y.order_id = p_order) then continue; end if;
        raise exception 'invalid_item';
      end if;
      v_qty := (it ->> 'qty')::int;
      if v_qty is null or v_qty < 0 or v_qty > 99 then raise exception 'invalid_qty'; end if;
      continue when v_qty >= i.qty; -- جهاز تاني قلّله قبلنا
      if v_prep and v_reason is null then raise exception 'reason_required'; end if;
      insert into public.order_removals (tenant_id, truck_id, order_id, item_id, product_id, name, options, qty, unit_price, unit_cost, wasted, reason, by)
      values (o.tenant_id, o.truck_id, p_order, i.id, i.product_id, i.name, app.item_options(i.id), i.qty - v_qty, i.unit_price, i.unit_cost, v_prep, v_reason, auth.uid());
      v_removed := v_removed || jsonb_build_object('name', i.name, 'options', app.item_options(i.id), 'qty', i.qty - v_qty, 'unit_price', i.unit_price);
      v_back := v_back || jsonb_build_object('id', i.id, 'from', i.qty, 'to', v_qty);
      if v_qty = 0 then delete from public.order_items x where x.id = i.id; else update public.order_items x set qty = v_qty where x.id = i.id; end if;
    else
      v_id := (it ->> 'id')::uuid;
      if v_id is null then raise exception 'invalid_item'; end if;
      continue when exists (select 1 from public.order_items x where x.id = v_id and x.order_id = p_order) or exists (select 1 from public.order_removals y where y.item_id = v_id and y.order_id = p_order);
      if exists (select 1 from public.order_items x where x.id = v_id) or exists (select 1 from jsonb_array_elements(v_new) x where x ->> 'id' = it ->> 'id') then raise exception 'invalid_item'; end if;
      v_new := v_new || jsonb_build_array(it);
    end if;
  end loop;
  if v_new = '[]' and v_removed = '[]' then return app.mask_order(o); end if;

  if v_new <> '[]' then
    if not app.tenant_active(o.tenant_id) then raise exception 'subscription_inactive'; end if;
    v_priced := app.price_items(o.tenant_id, v_new, null, false, app.business_day(o.tenant_id, now()));
    -- نفس الترتيب، فنحط رقم السطر اللي جه من الجهاز
    select jsonb_agg(p.v || jsonb_build_object('id', lower(n.v ->> 'id')) order by p.k) into v_added
    from jsonb_array_elements(v_priced -> 'items') with ordinality p(v, k) join jsonb_array_elements(v_new) with ordinality n(v, k) using (k);
    perform app.insert_items(o.tenant_id, p_order, v_added, v_now);
  end if;
  select sum(x.qty * x.unit_price), sum(x.qty * x.unit_cost) into v_sub, v_cost from public.order_items x where x.order_id = p_order;
  if v_sub is null then raise exception 'empty_order'; end if;
  v_off := app.rediscount(p_order, o.tenant_id, v_sub);
  select * into v_vat from app.vat_of(o.tenant_id, v_sub - v_off);
  -- صنف جديد على طلب جاهز: يرجع للمطبخ
  update public.orders x set subtotal = v_sub, discount_amount = v_off, total = v_sub - v_off, cost_total = v_cost, vat_rate = v_vat.rate, vat_amount = v_vat.amount, edited_at = v_now,
    status = case when x.status = 'ready' and v_new <> '[]' then 'preparing' else x.status::text end::app.order_status
  where x.id = p_order returning * into o;
  perform app.log_order(o.tenant_id, o.id, 'edit', jsonb_build_object('from', v_was, 'to', o.total, 'reason', v_reason, 'after_prep', v_prep,
    'added', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'options', app.item_options(x.id), 'qty', x.qty, 'unit_price', x.unit_price)), '[]') from public.order_items x where x.order_id = p_order and x.added_at = v_now),
    'removed', v_removed, 'discount', v_off));
  if v_removed <> '[]' then perform app.watch_cancels(o); end if;
  if v_off > 0 then perform app.watch_discounts(o.tenant_id, o.truck_id, (select d.given_by from public.order_discounts d where d.order_id = p_order)); end if;
  if v_back <> '[]' then perform app.stock_back(o, v_back, v_prep, v_reason); end if;
  if v_added <> '[]' then perform app.stock_out(o, (select array_agg((x ->> 'id')::uuid) from jsonb_array_elements(v_added) x), null); end if;
  return app.mask_order(o);
end $$;

-- جديد: قبل التجهيز البضاعة ترجع، وبعده هدر
create or replace function public.cancel_order(p_order uuid, p_reason text, p_refund boolean) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_role app.member_role; v_paid boolean; v_refund boolean; v_num bigint;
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

  perform app.watch_cancels(o);
  perform app.watch_discounts(o.tenant_id, o.truck_id, o.created_by); -- الإلغاء بينقّص المبيعات
  perform app.stock_back(o, (select jsonb_agg(jsonb_build_object('id', i.id, 'from', i.qty, 'to', 0) order by i.id) from public.order_items i where i.order_id = o.id), coalesce(o.preparing_at, o.ready_at) is not null, v_reason);
  return app.mask_order(o);
end $$;

-- جديد: حدود المخزون
create or replace function app.alert_rules_of(t uuid) returns public.alert_rules
language plpgsql stable security definer set search_path = '' as $$
declare r public.alert_rules;
begin
  select * into r from public.alert_rules x where x.tenant_id = t;
  if not found then r := row(t, true, 10, 3, 10, 5, 3, 30, 16, 100, 10, 5, 3, 3, true)::public.alert_rules; end if;
  return r;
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
      cancel_pct = v_new.cancel_pct, cancel_min = v_new.cancel_min, unpaid_minutes = v_new.unpaid_minutes, open_hours = v_new.open_hours, expense_limit = v_new.expense_limit,
      discount_limit = v_new.discount_limit, discount_pct = v_new.discount_pct,
      stock_pct = v_new.stock_pct, stock_units = v_new.stock_units, stock_required = v_new.stock_required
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

-- جديد: وردية اتقفلت من ساعة والبضاعة ما اتعدّتش (لو العدّ إجباري والمخزون كان شغال من أول الوردية)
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

  if r.stock_required then
    for x in
      select s.id, s.truck_id, s.closed_by, s.closed_at from public.shifts s
      where s.tenant_id = p_tenant and s.closed_at between now() - interval '8 days' and now() - interval '1 hour'
        and exists (select 1 from public.stock_items i where i.tenant_id = p_tenant and i.active and i.counting_since < s.opened_at)
        and not exists (select 1 from public.stock_counts c where c.tenant_id = p_tenant and c.shift_id = s.id) order by s.id
    loop
      perform app.raise_alert(p_tenant, x.truck_id, 'stock_uncounted', 'warn', x.closed_by, 'uncounted:' || x.id, jsonb_build_object('shift_id', x.id, 'closed_at', x.closed_at), false);
    end loop;
  end if;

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

-- جديد: شراء البضاعة مش مصروف في الصافي (تكلفتها بتتحسب لما تتباع، وإلا تتخصم مرتين). بيبان لوحده: stock_bought
create or replace function app.report_side(p_tenant uuid, p_from date, p_to date, p_truck uuid, p_cut timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(o) || to_jsonb(ex) from (
    select count(*) filter (where x.status <> 'cancelled') orders, count(*) filter (where x.status = 'cancelled') cancelled,
      coalesce(sum(x.total) filter (where x.payment_status = 'unpaid' and x.status <> 'cancelled'), 0) unpaid
    from public.orders x
    where x.tenant_id = p_tenant and x.business_day between p_from and p_to and (p_truck is null or x.truck_id = p_truck) and (p_cut is null or x.created_at < p_cut)
  ) o, (
    select coalesce(sum(e.amount) filter (where (p_truck is null or e.truck_id = p_truck) and not e.stock), 0) expenses, coalesce(sum(e.amount) filter (where e.truck_id is null and not e.stock), 0) general_expenses,
      coalesce(sum(e.amount) filter (where (p_truck is null or e.truck_id = p_truck) and e.stock), 0) stock_bought
    from (select y.*, exists (select 1 from public.stock_moves k where k.expense_id = y.id) stock from public.expenses y) e where e.tenant_id = p_tenant and e.spent_on between p_from and p_to and (p_cut is null or e.spent_on < p_to or e.created_at < p_cut)
  ) ex
$$;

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
      and not exists (select 1 from public.stock_moves k where k.expense_id = e.id)
  )
  select app.report_net((select to_jsonb(n) from n), app.report_side(p_tenant, p_from, p_to, p_truck, null)) || jsonb_build_object(
    'partial', v_cut is not null,
    'stock_no_cost', app.stock_no_cost(p_tenant),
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
  ex as (select e.truck_id, sum(e.amount) amount from public.expenses e where e.tenant_id = p_tenant and e.spent_on between p_from and p_to
    and not exists (select 1 from public.stock_moves k where k.expense_id = e.id) group by 1),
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

-- جديد: «كم لازم تبيع» من غير شراء البضاعة، لنفس السبب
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
  from public.expenses e where e.tenant_id = p_tenant and e.spent_on between v_from and v_to and (p_truck is null or e.truck_id = p_truck or e.truck_id is null)
    and not exists (select 1 from public.stock_moves k where k.expense_id = e.id);
  if v_days < 7 or v_rev <= 0 then return jsonb_build_object('status', 'early', 'work_days', v_days); end if;
  if v_fixed <= 0 then return jsonb_build_object('status', 'no_fixed', 'work_days', v_days); end if;
  v_margin := (v_rev - (n ->> 'vat')::numeric - (n ->> 'cost')::numeric - (n ->> 'waste')::numeric - v_other) / v_rev;
  return jsonb_build_object('status', case when v_margin > 0 then 'ok' else 'loss' end, 'work_days', v_days, 'fixed', round(v_fixed, 2), 'fixed_per_day', round(v_fixed / v_days, 2),
    'margin_pct', round(v_margin * 100, 1), 'sales_needed', case when v_margin > 0 then ceil(v_fixed / v_days / v_margin) end, 'avg_sales', round(v_rev / v_days, 2));
end $$;

-- ---------- 10) تشغيل الدوال ----------
revoke execute on function app.stock_lock(uuid), app.stock_no_cost(uuid), app.stock_balance(uuid, uuid, uuid), app.stock_unit_value(uuid, uuid), app.stock_gaps(uuid, uuid, timestamptz, timestamptz, uuid), app.stock_judge(uuid, uuid),
  app.stock_low(uuid, uuid, uuid, boolean), app.stock_put(public.stock_moves), app.stock_out(public.orders, uuid[], timestamptz), app.stock_back(public.orders, jsonb, boolean, text),
  app.expense_stock_undo(), app.expense_stock_guard() from public, anon, authenticated;
revoke execute on function public.save_stock_item(uuid, jsonb), public.set_stock_active(uuid, boolean), public.buy_stock(uuid, uuid, uuid, int, numeric, boolean, text), public.waste_stock(uuid, uuid, uuid, int, text),
  public.count_stock(uuid, uuid, jsonb), public.stock_overview(uuid, uuid), public.stock_report(uuid, date, date, uuid) from public, anon;
grant execute on function public.save_stock_item(uuid, jsonb), public.set_stock_active(uuid, boolean), public.buy_stock(uuid, uuid, uuid, int, numeric, boolean, text), public.waste_stock(uuid, uuid, uuid, int, text),
  public.count_stock(uuid, uuid, jsonb), public.stock_overview(uuid, uuid), public.stock_report(uuid, date, date, uuid) to authenticated;
