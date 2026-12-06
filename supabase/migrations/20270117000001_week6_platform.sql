-- =====================================================================
-- iTruckz — الأسبوع 6: لوحة السوبر أدمن والاشتراكات
-- =====================================================================

-- ---------- 1) الاشتراك بتاريخ انتهاء ----------
-- مدفوع لحد إمتى. بعد التاريخ ده فيه يومين سماح، وبعدين البيع يقف لوحده (من غير cron)
alter table public.tenants add column paid_until timestamptz;

create or replace function app.tenant_active(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (x.status = 'active' and (x.paid_until is null or x.paid_until + interval '2 days' > now()))
        or (x.status = 'trial' and x.trial_ends_at > now())
    from public.tenants x where x.id = t
  ), false)
$$;

-- السعر الشهري حسب الباقة (أسطول: 449 لـ 3 عربات + 129 لكل عربة زيادة)
create or replace function app.plan_price(p app.plan_code, extra int) returns numeric
language sql immutable set search_path = '' as $$
  select case p when 'basic' then 99 when 'pro' then 199 when 'fleet' then 449 + 129 * greatest(coalesce(extra, 0), 0) end::numeric
$$;

-- هل المستخدم الحالي سوبر أدمن؟ (للواجهة)
create or replace function public.am_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select app.is_platform_admin() $$;
revoke execute on function public.am_platform_admin() from public, anon;
grant execute on function public.am_platform_admin() to authenticated;

-- ---------- 2) تفعيل الاشتراك يدوياً (بعد التحويل أو STC Pay) ----------
-- يبدأ من النهارده، أو من آخر يوم مدفوع لو لسه ما خلصش (التجديد بدري ما يضيعش أيام)
create or replace function public.activate_subscription(
  p_tenant uuid, p_plan app.plan_code, p_months int, p_amount numeric, p_method text, p_reference text default null, p_extra_trucks int default 0
) returns public.subscriptions
language plpgsql security definer set search_path = '' as $$
declare t public.tenants; v_start date; v_end date; s public.subscriptions;
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_months not in (1, 3, 6, 12) then raise exception 'invalid_months'; end if;
  if p_amount is null or p_amount < 0 or p_amount > 100000 then raise exception 'invalid_amount'; end if;
  if coalesce(trim(p_method), '') not in ('transfer', 'stc_pay', 'cash', 'other') then raise exception 'invalid_method'; end if;
  if p_plan <> 'fleet' then p_extra_trucks := 0; end if;
  if coalesce(p_extra_trucks, 0) < 0 or p_extra_trucks > 50 then raise exception 'invalid_extra'; end if;

  select * into t from public.tenants x where x.id = p_tenant for update;
  if not found then raise exception 'not_found'; end if;

  v_start := greatest((now() at time zone 'Asia/Riyadh')::date,
                      coalesce(((t.paid_until at time zone 'Asia/Riyadh')::date), (now() at time zone 'Asia/Riyadh')::date));
  v_end := (v_start + make_interval(months => p_months))::date;

  insert into public.subscriptions (tenant_id, plan, period_start, period_end, amount, method, reference, activated_by)
  values (p_tenant, p_plan, v_start, v_end, p_amount, p_method, nullif(trim(coalesce(p_reference, '')), ''), auth.uid())
  returning * into s;

  update public.tenants set status = 'active', plan = p_plan, extra_trucks = coalesce(p_extra_trucks, 0),
    paid_until = (v_end::timestamp at time zone 'Asia/Riyadh')
  where id = p_tenant;

  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, auth.uid(), 'activate', 'subscription', s.id::text,
          jsonb_build_object('plan', p_plan, 'months', p_months, 'amount', p_amount, 'method', p_method, 'until', v_end));
  return s;
end $$;

-- إيقاف أو رجوع (مثلاً لو التحويل طلع مش صحيح)
create or replace function public.set_tenant_status(p_tenant uuid, p_suspend boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tenants;
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into t from public.tenants x where x.id = p_tenant for update;
  if not found then raise exception 'not_found'; end if;
  update public.tenants set status = case
      when p_suspend then 'suspended'::app.tenant_status
      when t.paid_until is not null then 'active'::app.tenant_status
      else 'trial'::app.tenant_status end
  where id = p_tenant;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id)
  values (p_tenant, auth.uid(), case when p_suspend then 'suspend' else 'resume' end, 'tenant', p_tenant::text);
end $$;

-- مدّ التجربة
create or replace function public.extend_trial(p_tenant uuid, p_days int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_days not between 1 and 60 then raise exception 'invalid_days'; end if;
  update public.tenants set trial_ends_at = greatest(trial_ends_at, now()) + make_interval(days => p_days)
  where id = p_tenant and status = 'trial';
  if not found then raise exception 'not_trial'; end if;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, auth.uid(), 'extend_trial', 'tenant', p_tenant::text, jsonb_build_object('days', p_days));
end $$;

-- ---------- 3) نظرة عامة للسوبر أدمن ----------
create or replace function public.platform_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_month date := date_trunc('month', now() at time zone 'Asia/Riyadh')::date;
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select jsonb_build_object(
    'tenants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'slug', t.slug, 'business_type', t.business_type, 'plan', t.plan, 'status', t.status,
        'extra_trucks', t.extra_trucks, 'trial_ends_at', t.trial_ends_at, 'paid_until', t.paid_until, 'created_at', t.created_at,
        'active', app.tenant_active(t.id),
        'price', app.plan_price(t.plan, t.extra_trucks),
        'trucks', (select count(*) from public.trucks k where k.tenant_id = t.id and k.active),
        'orders_7d', (select count(*) from public.orders o where o.tenant_id = t.id and o.created_at > now() - interval '7 days' and o.status <> 'cancelled'),
        'last_order_at', (select max(o.created_at) from public.orders o where o.tenant_id = t.id),
        'owner', (select jsonb_build_object('name', m.display_name, 'email', u.email) from public.memberships m join auth.users u on u.id = m.user_id
                  where m.tenant_id = t.id and m.role = 'owner' order by m.created_at limit 1)
      ) order by t.created_at desc) from public.tenants t), '[]'::jsonb),
    'income_month', coalesce((select sum(amount) from public.subscriptions s where s.created_at >= v_month::timestamp at time zone 'Asia/Riyadh'), 0),
    'income_total', coalesce((select sum(amount) from public.subscriptions), 0),
    'mrr', coalesce((select sum(app.plan_price(t.plan, t.extra_trucks)) from public.tenants t where t.status = 'active' and app.tenant_active(t.id)), 0),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('tenant', t.name, 'plan', s.plan, 'amount', s.amount, 'method', s.method, 'reference', s.reference,
                                          'until', s.period_end, 'at', s.created_at) order by s.created_at desc)
      from (select * from public.subscriptions order by created_at desc limit 20) s join public.tenants t on t.id = s.tenant_id), '[]'::jsonb)
  ) into r;
  return r;
end $$;

revoke execute on function public.activate_subscription(uuid, app.plan_code, int, numeric, text, text, int), public.set_tenant_status(uuid, boolean),
  public.extend_trial(uuid, int), public.platform_overview() from public, anon;
grant execute on function public.activate_subscription(uuid, app.plan_code, int, numeric, text, text, int), public.set_tenant_status(uuid, boolean),
  public.extend_trial(uuid, int), public.platform_overview() to authenticated;
