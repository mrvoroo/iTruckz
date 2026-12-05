-- =====================================================================
-- iTruckz — بقية الأسبوع 2: حالة الاشتراك، حد العربات، ترتيب المنيو
-- =====================================================================

-- ---------- الاشتراك ----------
-- العميل يقدر يبيع لو اشتراكه فعّال، أو لسه في فترة التجربة
create or replace function app.tenant_active(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select x.status = 'active' or (x.status = 'trial' and x.trial_ends_at > now())
    from public.tenants x where x.id = t
  ), false)
$$;
grant execute on function app.tenant_active(uuid) to authenticated, service_role;

-- ما ينفع طلب جديد لو التجربة خلصت أو الاشتراك موقوف (حتى لو الجهاز رفع طلب قديم بعد رجوع النت)
create or replace function app.guard_order_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not app.tenant_active(new.tenant_id) then
    raise exception 'subscription_inactive' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger orders_require_active before insert on public.orders
  for each row execute function app.guard_order_insert();

-- ---------- حد العربات حسب الباقة ----------
-- عربات إضافية فوق الـ 3 في باقة الأسطول (129 ر.س لكل عربة) — السوبر أدمن بس يعدّلها
alter table public.tenants add column extra_trucks int not null default 0 check (extra_trucks >= 0);

-- التجربة: لحد 3 عشان المالك يجرب الأسطول · أساسي واحترافي: عربة وحدة · أسطول: 3 والزيادة يفعّلها السوبر أدمن
create or replace function app.truck_limit(t uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case
    when x.status = 'trial' then 3
    when x.plan = 'fleet' then greatest(3, coalesce(x.extra_trucks, 0) + 3)
    else 1
  end
  from public.tenants x where x.id = t
$$;
grant execute on function app.truck_limit(uuid) to authenticated, service_role;

create or replace function app.guard_truck_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  if new.active and (tg_op = 'INSERT' or not old.active) then
    select count(*) into v_count from public.trucks where tenant_id = new.tenant_id and active and id <> new.id;
    if v_count >= app.truck_limit(new.tenant_id) then
      raise exception 'truck_limit' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger trucks_limit before insert or update of active on public.trucks
  for each row execute function app.guard_truck_limit();

-- ما ينفع نوقف آخر عربة شغالة
create or replace function app.guard_last_truck() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.active and not new.active
     and not exists (select 1 from public.trucks where tenant_id = old.tenant_id and active and id <> old.id) then
    raise exception 'last_truck';
  end if;
  return new;
end $$;
create trigger trucks_last before update of active on public.trucks
  for each row execute function app.guard_last_truck();

-- ---------- المنيو ----------
-- المالك والأدمن يقدرون يحذفون تصنيف فاضي بس (المنتجات تفضل، والتصنيف ينشال منها لو اتحذف)
alter table public.products drop constraint products_tenant_id_category_id_fkey;
alter table public.products add constraint products_tenant_id_category_id_fkey
  foreign key (tenant_id, category_id) references public.categories (tenant_id, id) on delete set null (category_id);
