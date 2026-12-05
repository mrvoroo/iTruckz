-- =====================================================================
-- iTruckz — الأسبوع 5 (الجزء الأول): الشغل بدون نت
-- =====================================================================

-- ---------- 1) الطلب اللي اتعمل بدون نت ----------
-- نفس place_order، بس يوم الطلب (ورقمه) من وقت الجهاز لما يترفع متأخر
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
  v_paid boolean := coalesce((p_order ->> 'paid')::boolean, false);
  v_method app.payment_method := coalesce(nullif(p_order ->> 'payment_method', ''), 'later')::app.payment_method;
  v_device timestamptz := nullif(p_order ->> 'device_created_at', '')::timestamptz;
  v_day date;
  v_num int;
  v_total numeric(12, 2) := 0;
  v_cost numeric(12, 2) := 0;
  it jsonb;
  p public.products;
begin
  -- يوم الطلب من وقت الجهاز (طلب اتعمل بدون نت قبل نص الليل ينحسب على يومه)، بشرط يكون خلال آخر 24 ساعة
  v_day := ((case when v_device between now() - interval '24 hours' and now() + interval '5 minutes' then v_device else now() end)
            at time zone 'Asia/Riyadh')::date;
  if v_role is null or v_role not in ('owner', 'admin', 'runner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not app.can_see_truck(p_tenant, v_truck) then raise exception 'forbidden_truck' using errcode = '42501'; end if;

  -- نفس الطلب انرفع قبل؟ نرجّعه بدون ما نكرره
  select * into v_existing from public.orders o where o.id = v_id;
  if found then
    if v_existing.tenant_id <> p_tenant then raise exception 'forbidden' using errcode = '42501'; end if;
    return v_existing;
  end if;

  if jsonb_array_length(coalesce(p_order -> 'items', '[]'::jsonb)) = 0 then raise exception 'empty_order'; end if;
  if v_paid and v_method = 'later' then raise exception 'paid_needs_method'; end if;

  -- الأسعار والتكلفة من السيرفر (مو من الجهاز)
  for it in select * from jsonb_array_elements(p_order -> 'items') loop
    select * into p from public.products pr where pr.id = (it ->> 'product_id')::uuid and pr.tenant_id = p_tenant;
    if not found then raise exception 'unknown_product'; end if;
    v_total := v_total + greatest(1, coalesce((it ->> 'qty')::int, 1)) * p.price;
    v_cost := v_cost + greatest(1, coalesce((it ->> 'qty')::int, 1)) * p.cost;
  end loop;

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
                             payment_status, payment_method, bank_account_id, total, cost_total, created_by, device_created_at, paid_at)
  values (v_id, p_tenant, v_truck, v_num, v_day, v_customer, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', ''),
          v_plate, v_phone, nullif(p_order ->> 'note', ''),
          case when v_paid then 'paid'::app.payment_status else 'unpaid'::app.payment_status end, v_method,
          nullif(p_order ->> 'bank_account_id', '')::uuid, v_total, v_cost, auth.uid(), nullif(p_order ->> 'device_created_at', '')::timestamptz,
          case when v_paid then now() end)
  returning * into v_order;

  for it in select * from jsonb_array_elements(p_order -> 'items') loop
    select * into p from public.products pr where pr.id = (it ->> 'product_id')::uuid and pr.tenant_id = p_tenant;
    insert into public.order_items (tenant_id, order_id, product_id, name, qty, unit_price, unit_cost, sugar, note)
    values (p_tenant, v_id, p.id, p.name, greatest(1, coalesce((it ->> 'qty')::int, 1)), p.price, p.cost,
            case when p.has_sugar then coalesce(nullif(it ->> 'sugar', ''), 'normal')::app.sugar_level end, nullif(it ->> 'note', ''));
  end loop;

  if v_customer is not null then
    update public.customers c set orders_count = c.orders_count + 1, last_order_at = now(),
      total_paid = c.total_paid + case when v_paid then v_order.total else 0 end
    where c.id = v_customer;
  end if;
  return v_order;
end $$;

-- ---------- 2) نسخة العملاء على الجهاز (للبحث باللوحة بدون نت) ----------
-- security invoker: يمر على RLS، فالمندوب يشوف أصناف آخر طلب من عربته بس (زي customer_lookup)
create index if not exists orders_customer_idx on public.orders (tenant_id, customer_id, created_at desc);

create or replace function public.customers_snapshot(p_tenant uuid, p_limit int default 300)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.last_order_at desc nulls last), '[]'::jsonb) from (
    select c.id, c.plate, c.car_type, c.car_color, c.phone, c.orders_count, c.total_paid, c.last_order_at,
      coalesce((
        select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.name, 'qty', i.qty, 'sugar', i.sugar, 'note', i.note) order by i.name)
        from public.order_items i
        where i.tenant_id = p_tenant and i.product_id is not null and i.order_id = (
          select o.id from public.orders o
          where o.tenant_id = p_tenant and o.customer_id = c.id and o.status <> 'cancelled'
          order by o.created_at desc, o.device_created_at desc nulls last limit 1)
      ), '[]'::jsonb) as last_items
    from public.customers c
    where c.tenant_id = p_tenant and c.plate is not null
    order by c.last_order_at desc nulls last
    limit least(greatest(coalesce(p_limit, 300), 1), 1000)
  ) x
$$;
revoke execute on function public.customers_snapshot(uuid, int) from public, anon;
grant execute on function public.customers_snapshot(uuid, int) to authenticated;

-- ---------- 3) مسح عميل كامل كان بيفشل ----------
-- سجل التغييرات كان بيحاول يكتب سطر لعميل اتمسح خلاص (المنتجات والموظفين بيتمسحوا معاه)
create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record := case when tg_op = 'DELETE' then old else new end;
begin
  if not exists (select 1 from public.tenants t where t.id = r.tenant_id) then return r; end if;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (r.tenant_id, auth.uid(), lower(tg_op), tg_table_name, r.id::text,
          case when tg_op = 'UPDATE' then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new)) else to_jsonb(r) end);
  return r;
end $$;
