-- =====================================================================
-- ملاحظات تجربة AhmadZz (22 ديسمبر): العدّ جرد حقيقي حتى أول مرة، والسيارة تتحدد بعد الطلب
-- =====================================================================

-- ---------- 1) أول عدّ بعد شراء مسجل يتقارن بيه ----------
create or replace function app.stock_gaps(p_tenant uuid, p_truck uuid, p_a timestamptz, p_b timestamptz, p_item uuid default null)
returns table (key text, truck_id uuid, item_id uuid, shift_id uuid, at timestamptz, diff int, used int, value numeric, staff uuid, people uuid[], counted_by uuid)
language sql stable security definer set search_path = '' as $$
  with l as (
    select k.id, k.truck_id, k.shift_id, k.at, k.by, x.item_id, x.unit_value,
      -- ما انعدّش قبل كده: من ساعة ما الصنف بقى بينعدّ (الشراء المسجل قبل أول عدّ)
      coalesce((select max(q.at) from public.stock_counts q join public.stock_count_lines y on y.count_id = q.id and y.item_id = x.item_id
        where q.tenant_id = p_tenant and q.truck_id = k.truck_id and q.at < k.at), (select i.counting_since from public.stock_items i where i.id = x.item_id)) since,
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
    -- أول عدّ من غير شراء مسجل قبله = بداية، وتصليحه في نفس النص ساعة زيه.
    -- لو فيه شراء مسجل يبقى جرد: اللي قدامه لازم يطابق المسجل، والفرق يبان. (صنف وقف ورجع: القديم ما يتحاسبش عليه)
    if found then v_first := v_prev.first and v_prev.at > v_at - interval '30 minutes';
    else v_first := v_bal <= 0 or exists (select 1 from public.stock_moves m where m.tenant_id = v_t and m.truck_id = p_truck and m.item_id = l.id and m.at < l.counting_since);
    end if;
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

-- ---------- 2) السيارة بعد الطلب ----------
-- وقت الزحمة الطلب بيتبعت من غير سيارة، والمندوب يحددها بعدين. النوع واللون بس: ولا فلوس ولا حالة. فاضي = امسحها
create or replace function public.set_order_car(p_order uuid, p_type text, p_color text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_type text := left(nullif(trim(p_type), ''), 30); v_color text := left(nullif(trim(p_color), ''), 20);
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status = 'cancelled' then raise exception 'order_closed'; end if;
  update public.orders set car_type = v_type, car_color = v_color where id = p_order and (car_type, car_color) is distinct from (v_type, v_color);
  -- العميل المعروف (باللوحة أو الجوال) تتحفظ سيارته للمرة الجاية، زي place_order
  update public.customers c set car_type = coalesce(v_type, c.car_type), car_color = coalesce(v_color, c.car_color) where c.id = o.customer_id and c.tenant_id = o.tenant_id;
end $$;
revoke execute on function public.set_order_car(uuid, text, text) from public, anon;
grant execute on function public.set_order_car(uuid, text, text) to authenticated;
