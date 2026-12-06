-- =====================================================================
-- iTruckz — حساب المطوّر: دخول بخطوتين، ومدينة الترك، وتقارير المنصة كاملة
-- =====================================================================

-- ---------- 1) مدينة الترك (لقرارات التوسع والتسعير) ----------
alter table public.tenants add column city text check (city is null or length(trim(city)) between 2 and 40);
grant update (city) on public.tenants to authenticated;

drop function public.create_tenant(text, text, app.business_type, text);
create or replace function public.create_tenant(p_name text, p_slug text, p_business_type app.business_type, p_display_name text, p_city text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if exists (select 1 from public.memberships m where m.user_id = auth.uid()) then
    raise exception 'already_member' using errcode = '23505';
  end if;
  p_slug := lower(trim(p_slug));
  if not public.slug_available(p_slug) then raise exception 'slug_unavailable' using errcode = '23505'; end if;
  insert into public.tenants (name, slug, business_type, city)
  values (trim(p_name), p_slug, p_business_type, nullif(trim(coalesce(p_city, '')), '')) returning id into v_tenant;
  insert into public.trucks (tenant_id, name) values (v_tenant, 'العربة 1');
  insert into public.memberships (tenant_id, user_id, display_name, role) values (v_tenant, auth.uid(), trim(p_display_name), 'owner');
  perform app.seed_menu(v_tenant, p_business_type);
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id) values (v_tenant, auth.uid(), 'create', 'tenant', v_tenant::text);
  return v_tenant;
end $$;
revoke execute on function public.create_tenant(text, text, app.business_type, text, text) from public, anon;
grant execute on function public.create_tenant(text, text, app.business_type, text, text) to authenticated;

-- ---------- 2) المطوّر لازم يدخل بخطوتين ----------
-- الإيميل لوحده ما يكفي: صلاحيات المنصة كلها محتاجة جلسة aal2 (كود تطبيق المصادقة)
create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins p where p.user_id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- للواجهة: none (مش مطوّر) · needs_mfa (مطوّر ولسه ما دخلش الكود) · ok
create or replace function public.platform_admin_status() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.platform_admins p where p.user_id = auth.uid()) then 'none'
    when coalesce(auth.jwt() ->> 'aal', '') = 'aal2' then 'ok'
    else 'needs_mfa' end
$$;
revoke execute on function public.platform_admin_status() from public, anon;
grant execute on function public.platform_admin_status() to authenticated;

-- ---------- 3) نظرة عامة على المنصة ----------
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
  o as (select * from public.orders where created_at >= v_from and status <> 'cancelled')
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
    'gmv', coalesce((select sum(total) from o where payment_status = 'paid'), 0),
    'orders', (select count(*) from o),
    'active_tenants', (select count(distinct tenant_id) from o),
    'customers', (select count(*) from public.customers),
    'trucks', (select count(*) from public.trucks where active),
    'series', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d, 'signups', s, 'orders', n, 'gmv', g, 'active', a) order by d), '[]'::jsonb) from (
        select g.d::date d,
          (select count(*) from t where (t.created_at at time zone 'Asia/Riyadh')::date = g.d::date) s,
          (select count(*) from o where o.business_day = g.d::date) n,
          coalesce((select sum(total) from o where o.business_day = g.d::date and o.payment_status = 'paid'), 0) g,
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

-- ---------- 4) كل التركات بأرقامها (آخر 30 يوم) ----------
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
             coalesce(sum(o.total) filter (where o.payment_status = 'paid'), 0) as sales,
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

-- ---------- 5) شاشة ترك واحد بكل تفاصيله ----------
create or replace function public.platform_tenant(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_today date := (now() at time zone 'Asia/Riyadh')::date; v_from date := v_today - 29;
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.tenants where id = p_id) then return null; end if;

  with o as (select * from public.orders where tenant_id = p_id and business_day between v_from and v_today)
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
      'sales', coalesce((select sum(total) from o where payment_status = 'paid'), 0),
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
                     coalesce((select sum(total) from o where business_day = g.d::date and payment_status = 'paid'), 0) s
              from generate_series(v_from, v_today, interval '1 day') g(d)) x),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'orders', c) order by h), '[]'::jsonb) from (
              select extract(hour from created_at at time zone 'Asia/Riyadh')::int h, count(*) c from o where status <> 'cancelled' group by 1) x),
    'top_products', (select coalesce(jsonb_agg(to_jsonb(p) order by p.revenue desc), '[]'::jsonb) from (
              select i.name, sum(i.qty) qty, sum(i.qty * i.unit_price) revenue from public.order_items i join o on o.id = i.order_id
              where i.tenant_id = p_id and o.payment_status = 'paid' and o.status <> 'cancelled' group by i.name order by 3 desc limit 8) p),
    'trucks', (select coalesce(jsonb_agg(jsonb_build_object('name', k.name, 'active', k.active,
                 'orders', (select count(*) from o where o.truck_id = k.id and o.status <> 'cancelled'),
                 'sales', coalesce((select sum(total) from o where o.truck_id = k.id and o.payment_status = 'paid'), 0),
                 'location', (select jsonb_build_object('name', l.name, 'lat', l.lat, 'lng', l.lng, 'since', l.started_at) from public.locations l
                              where l.truck_id = k.id and l.tenant_id = p_id order by l.started_at desc limit 1)) order by k.created_at), '[]'::jsonb)
               from public.trucks k where k.tenant_id = p_id),
    'staff', (select coalesce(jsonb_object_agg(role, c), '{}'::jsonb) from (select role, count(*) c from public.memberships where tenant_id = p_id and active group by 1) x),
    'methods', (select coalesce(jsonb_object_agg(payment_method, s), '{}'::jsonb) from (select payment_method, sum(total) s from o where payment_status = 'paid' group by 1) x),
    'expenses_by', (select coalesce(jsonb_object_agg(category, s), '{}'::jsonb) from (
              select category, sum(amount) s from public.expenses where tenant_id = p_id and spent_on between v_from and v_today group by 1) x),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('action', action, 'entity', entity, 'at', at) order by at desc), '[]'::jsonb) from (
              select action, entity, at from public.audit_log where tenant_id = p_id order by at desc limit 15) a)
  ) into r;
  return r;
end $$;

revoke execute on function public.platform_stats(int), public.platform_tenants(), public.platform_tenant(uuid) from public, anon;
grant execute on function public.platform_stats(int), public.platform_tenants(), public.platform_tenant(uuid) to authenticated;
