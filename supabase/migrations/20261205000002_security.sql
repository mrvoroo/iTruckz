-- =====================================================================
-- iTruckz — الحماية (RLS) والدوال
-- القاعدة: ولا عربة تشوف أو تعدّل بيانات عربة ثانية، حتى لو فيه خطأ في الكود.
-- =====================================================================

-- ---------- دوال مساعدة (security definer عشان ما تدخل في حلقة RLS) ----------
create or replace function app.my_role(t uuid) returns app.member_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.memberships m
  where m.tenant_id = t and m.user_id = auth.uid() and m.active
$$;

create or replace function app.my_truck(t uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.truck_id from public.memberships m
  where m.tenant_id = t and m.user_id = auth.uid() and m.active
$$;

create or replace function app.is_member(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.my_role(t) is not null
$$;

create or replace function app.is_manager(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.my_role(t) in ('owner', 'admin'), false)
$$;

create or replace function app.is_owner(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.my_role(t) = 'owner', false)
$$;

-- المالك والأدمن يشوفون كل العربات، والمندوب والمطبخ عربتهم بس
create or replace function app.can_see_truck(t uuid, truck uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_manager(t) or (app.is_member(t) and app.my_truck(t) = truck)
$$;

create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins p where p.user_id = auth.uid())
$$;

grant execute on all functions in schema app to authenticated;

-- ---------- الصلاحيات الأساسية ----------
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
grant select on public.reserved_slugs to anon, authenticated;

-- العميل يعدّل الاسم والنشاط والرقم الضريبي بس (الباقة والحالة من السوبر أدمن)
revoke insert, update, delete on public.tenants from authenticated;
grant update (name, business_type, vat_number) on public.tenants to authenticated;
-- الطلبات تنشأ من الدالة place_order فقط (أسعار وتكلفة من السيرفر + بدون تكرار)
revoke insert, delete on public.orders from authenticated;
revoke insert, update, delete on public.order_items from authenticated;
revoke all on public.order_counters from authenticated;
revoke insert, update, delete on public.audit_log from authenticated;
revoke insert, update, delete on public.subscriptions from authenticated;
revoke insert, update, delete on public.invoices from authenticated;
revoke insert, update, delete on public.platform_admins from authenticated;
revoke insert, update, delete on public.reserved_slugs from authenticated;

-- ---------- تفعيل RLS على كل الجداول ----------
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

-- ---------- السياسات ----------
create policy "own row" on public.platform_admins for select using (user_id = auth.uid());
create policy "public read" on public.reserved_slugs for select using (true);

create policy "members read" on public.tenants for select using (app.is_member(id) or app.is_platform_admin());
create policy "owner updates" on public.tenants for update using (app.is_owner(id)) with check (app.is_owner(id));

create policy "members read" on public.trucks for select using (app.is_member(tenant_id));
create policy "owner writes" on public.trucks for insert with check (app.is_owner(tenant_id));
create policy "owner updates" on public.trucks for update using (app.is_owner(tenant_id)) with check (app.is_owner(tenant_id));

create policy "members read" on public.memberships for select using (app.is_member(tenant_id));
-- الأدمن يضيف ويعدّل الموظفين، بس ما يلمس المالك ولا يسوي مالك جديد
create policy "managers insert" on public.memberships for insert
  with check (app.is_manager(tenant_id) and (role <> 'owner' or app.is_owner(tenant_id)));
create policy "managers update" on public.memberships for update
  using (app.is_manager(tenant_id) and (role <> 'owner' or app.is_owner(tenant_id)))
  with check (app.is_manager(tenant_id) and (role <> 'owner' or app.is_owner(tenant_id)));
create policy "managers delete" on public.memberships for delete
  using (app.is_manager(tenant_id) and (role <> 'owner' or app.is_owner(tenant_id)));

create policy "managers read" on public.devices for select using (app.is_manager(tenant_id));
create policy "managers write" on public.devices for insert with check (app.is_manager(tenant_id));
create policy "managers update" on public.devices for update using (app.is_manager(tenant_id)) with check (app.is_manager(tenant_id));

create policy "members read" on public.categories for select using (app.is_member(tenant_id));
create policy "managers insert" on public.categories for insert with check (app.is_manager(tenant_id));
create policy "managers update" on public.categories for update using (app.is_manager(tenant_id)) with check (app.is_manager(tenant_id));
create policy "managers delete" on public.categories for delete using (app.is_manager(tenant_id));

create policy "members read" on public.products for select using (app.is_member(tenant_id));
create policy "managers insert" on public.products for insert with check (app.is_manager(tenant_id));
create policy "managers update" on public.products for update using (app.is_manager(tenant_id)) with check (app.is_manager(tenant_id));
create policy "managers delete" on public.products for delete using (app.is_manager(tenant_id));

create policy "members read" on public.bank_accounts for select using (app.is_member(tenant_id));
create policy "managers insert" on public.bank_accounts for insert with check (app.is_manager(tenant_id));
create policy "managers update" on public.bank_accounts for update using (app.is_manager(tenant_id)) with check (app.is_manager(tenant_id));
create policy "managers delete" on public.bank_accounts for delete using (app.is_manager(tenant_id));

create policy "members read" on public.customers for select using (app.is_member(tenant_id));
create policy "staff update" on public.customers for update
  using (app.my_role(tenant_id) in ('owner', 'admin', 'runner'))
  with check (app.my_role(tenant_id) in ('owner', 'admin', 'runner'));
create policy "managers delete" on public.customers for delete using (app.is_manager(tenant_id));

create policy "truck read" on public.orders for select using (app.can_see_truck(tenant_id, truck_id));
create policy "truck update" on public.orders for update
  using (app.can_see_truck(tenant_id, truck_id)) with check (app.can_see_truck(tenant_id, truck_id));

create policy "truck read" on public.order_items for select
  using (exists (select 1 from public.orders o where o.id = order_id and o.tenant_id = order_items.tenant_id));

create policy "truck read" on public.shifts for select using (app.can_see_truck(tenant_id, truck_id));
create policy "staff open" on public.shifts for insert
  with check (app.my_role(tenant_id) in ('owner', 'admin', 'runner') and app.can_see_truck(tenant_id, truck_id) and opened_by = auth.uid());
create policy "staff close" on public.shifts for update
  using (app.my_role(tenant_id) in ('owner', 'admin', 'runner') and app.can_see_truck(tenant_id, truck_id))
  with check (app.can_see_truck(tenant_id, truck_id));

create policy "managers read" on public.expenses for select using (app.is_manager(tenant_id));
create policy "managers insert" on public.expenses for insert with check (app.is_manager(tenant_id) and created_by = auth.uid());
create policy "managers update" on public.expenses for update using (app.is_manager(tenant_id)) with check (app.is_manager(tenant_id));
create policy "managers delete" on public.expenses for delete using (app.is_manager(tenant_id));

create policy "members read" on public.locations for select using (app.is_member(tenant_id));
create policy "managers insert" on public.locations for insert with check (app.is_manager(tenant_id));
create policy "managers update" on public.locations for update using (app.is_manager(tenant_id)) with check (app.is_manager(tenant_id));

create policy "managers read" on public.audit_log for select using (app.is_manager(tenant_id));
create policy "owner read" on public.subscriptions for select using (app.is_owner(tenant_id) or app.is_platform_admin());
create policy "members read" on public.invoices for select using (app.is_member(tenant_id));

-- =====================================================================
-- الدوال
-- =====================================================================

-- هل الرابط متاح؟ (يستخدمها نموذج التسجيل)
create or replace function public.slug_available(p_slug text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_slug ~ '^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$'
     and not exists (select 1 from public.reserved_slugs r where r.slug = p_slug)
     and not exists (select 1 from public.tenants t where t.slug = p_slug)
$$;
grant execute on function public.slug_available(text) to anon, authenticated;

-- تسجيل عربة جديدة: العميل + أول عربة + المالك + 14 يوم تجربة
create or replace function public.create_tenant(p_name text, p_slug text, p_business_type app.business_type, p_display_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  p_slug := lower(trim(p_slug));
  if not public.slug_available(p_slug) then raise exception 'slug_unavailable' using errcode = '23505'; end if;
  insert into public.tenants (name, slug, business_type) values (trim(p_name), p_slug, p_business_type) returning id into v_tenant;
  insert into public.trucks (tenant_id, name) values (v_tenant, 'العربة 1');
  insert into public.memberships (tenant_id, user_id, display_name, role) values (v_tenant, auth.uid(), trim(p_display_name), 'owner');
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id) values (v_tenant, auth.uid(), 'create', 'tenant', v_tenant::text);
  return v_tenant;
end $$;
revoke execute on function public.create_tenant(text, text, app.business_type, text) from public, anon;
grant execute on function public.create_tenant(text, text, app.business_type, text) to authenticated;

-- إنشاء طلب: بدون تكرار (id من الجهاز)، والأسعار والتكلفة من السيرفر
-- p_order: {id, truck_id, car_type, car_color, plate, phone, note, payment_method, bank_account_id, paid, device_created_at,
--           items: [{product_id, qty, sugar, note}]}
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
  v_day date := (now() at time zone 'Asia/Riyadh')::date;
  v_num int;
  v_total numeric(12, 2) := 0;
  v_cost numeric(12, 2) := 0;
  it jsonb;
  p public.products;
begin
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
revoke execute on function public.place_order(uuid, jsonb) from public, anon;
grant execute on function public.place_order(uuid, jsonb) to authenticated;

-- قواعد تعديل الطلب (حالة ودفع) — تشتغل حتى لو التعديل جاي مباشرة من العميل
create or replace function app.guard_order_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role app.member_role := app.my_role(new.tenant_id);
begin
  if new.id <> old.id or new.tenant_id <> old.tenant_id or new.truck_id <> old.truck_id or new.number is distinct from old.number
     or new.total <> old.total or new.cost_total <> old.cost_total or new.created_by <> old.created_by or new.created_at <> old.created_at then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  if auth.uid() is null then return new; end if; -- service role

  if old.status in ('delivered', 'cancelled') and (new.status <> old.status or new.payment_status <> old.payment_status) then
    raise exception 'order_closed';
  end if;

  if new.status <> old.status then
    if v_role = 'kitchen' and not (old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready')) then
      raise exception 'kitchen_forbidden' using errcode = '42501';
    end if;
    if not ((old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready'), ('ready','delivered'))
            or new.status = 'cancelled') then
      raise exception 'invalid_transition';
    end if;
    if new.status = 'delivered' and new.payment_status <> 'paid' then raise exception 'deliver_requires_payment'; end if;
    if new.status = 'cancelled' then
      if coalesce(trim(new.cancel_reason), '') = '' then raise exception 'cancel_requires_reason'; end if;
      if v_role in ('runner', 'kitchen') and old.payment_status = 'paid' then raise exception 'runner_cannot_cancel_paid' using errcode = '42501'; end if;
      new.cancelled_at := now(); new.cancelled_by := auth.uid();
    end if;
    if new.status = 'preparing' then new.preparing_at := now(); end if;
    if new.status = 'ready' then new.ready_at := now(); end if;
    if new.status = 'delivered' then new.delivered_at := now(); end if;
  end if;

  if new.payment_status <> old.payment_status or new.payment_method <> old.payment_method then
    if v_role = 'kitchen' then raise exception 'kitchen_forbidden' using errcode = '42501'; end if;
    if old.payment_status = 'paid' and new.payment_status = 'unpaid' and v_role not in ('owner', 'admin') then
      raise exception 'only_manager_unpay' using errcode = '42501';
    end if;
    if new.payment_status = 'paid' and new.payment_method = 'later' then raise exception 'paid_needs_method'; end if;
    if new.payment_status = 'paid' and old.payment_status = 'unpaid' then
      new.paid_at := now();
      update public.customers c set total_paid = c.total_paid + new.total where c.id = new.customer_id;
    elsif new.payment_status = 'unpaid' and old.payment_status = 'paid' then
      new.paid_at := null;
      update public.customers c set total_paid = greatest(0, c.total_paid - new.total) where c.id = new.customer_id;
    end if;
  end if;

  if new.status = 'cancelled' or new.payment_status <> old.payment_status then
    insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
    values (new.tenant_id, auth.uid(), case when new.status = 'cancelled' then 'cancel' else 'payment' end, 'order', new.id::text,
            jsonb_build_object('from', jsonb_build_object('status', old.status, 'payment', old.payment_status),
                               'to', jsonb_build_object('status', new.status, 'payment', new.payment_status, 'method', new.payment_method),
                               'reason', new.cancel_reason));
  end if;
  return new;
end $$;
create trigger orders_guard before update on public.orders for each row execute function app.guard_order_update();

-- ما ينفع نشيل آخر مالك
create or replace function app.guard_last_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- حذف العميل كله (cascade) مسموح
  if not exists (select 1 from public.tenants t where t.id = old.tenant_id) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner' or not new.active) then
    if not exists (select 1 from public.memberships m where m.tenant_id = old.tenant_id and m.role = 'owner' and m.active and m.id <> old.id) then
      raise exception 'last_owner';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger memberships_last_owner before update or delete on public.memberships for each row execute function app.guard_last_owner();

-- سجل تغييرات المنتجات والموظفين
create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record := case when tg_op = 'DELETE' then old else new end;
begin
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (r.tenant_id, auth.uid(), lower(tg_op), tg_table_name, r.id::text,
          case when tg_op = 'UPDATE' then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new)) else to_jsonb(r) end);
  return r;
end $$;
create trigger products_audit after insert or update or delete on public.products for each row execute function app.audit_row();
create trigger memberships_audit after insert or update or delete on public.memberships for each row execute function app.audit_row();

-- التحديث اللحظي (موجود في Supabase فقط)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.order_items;
  end if;
end $$;
