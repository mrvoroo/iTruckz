-- =====================================================================
-- iTruckz — الأسبوع 3: شاشة الطلب
-- =====================================================================

-- اللوحة بنفس صيغة place_order: حروف كبيرة بدون مسافات
create or replace function app.normalize_plate(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(coalesce(p, ''), '\s+', '', 'g')), '')
$$;
grant execute on function app.normalize_plate(text) to authenticated;

-- العميل باللوحة: عدد طلباته، المدفوع، آخر طلب وأصنافه (لزر «كرّر آخر طلب»)
-- security invoker: يمر على RLS، فالمندوب يشوف آخر طلب من عربته بس
create or replace function public.customer_lookup(p_tenant uuid, p_plate text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with c as (
    select * from public.customers
    where tenant_id = p_tenant and plate = app.normalize_plate(p_plate)
  ),
  last_order as (
    select o.id, o.created_at, o.total from public.orders o, c
    where o.tenant_id = p_tenant and o.customer_id = c.id and o.status <> 'cancelled'
    order by o.created_at desc limit 1
  )
  select case when not exists (select 1 from c) then null else jsonb_build_object(
    'id', c.id,
    'plate', c.plate,
    'car_type', c.car_type,
    'car_color', c.car_color,
    'phone', c.phone,
    'orders_count', c.orders_count,
    'total_paid', c.total_paid,
    'last_order_at', c.last_order_at,
    'last_items', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.name, 'qty', i.qty, 'sugar', i.sugar, 'note', i.note) order by i.name)
      from public.order_items i, last_order l
      where i.order_id = l.id and i.tenant_id = p_tenant and i.product_id is not null
    ), '[]'::jsonb)
  ) end
  from (select 1) one left join c on true
$$;
revoke execute on function public.customer_lookup(uuid, text) from public, anon;
grant execute on function public.customer_lookup(uuid, text) to authenticated;

-- الطلبات النشطة تتجاب كثير (قائمة المندوب والمطبخ)
create index if not exists orders_active_idx on public.orders (tenant_id, truck_id, business_day) where status not in ('delivered', 'cancelled');
