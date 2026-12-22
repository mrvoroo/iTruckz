-- =====================================================================
-- المرحلة 9-أ: سجل أخطاء عندنا، حد محاولات بالـ IP والجهاز، شهادة «فاتورة» وإيقاف الربط، ومسح بيانات عميل
-- =====================================================================

-- ---------- 1) سجل الأخطاء ----------
-- من غير نص الخطأ ولا أي بيانات: كود ومكان ونسخة وعدد بس. القيود تحت بترفض أي حاجة شكلها رقم جوال أو كلام
create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id) on delete cascade, -- فاضي: خطأ قبل الدخول
  code text not null check (code ~ '^[a-z0-9_.-]{1,60}$' and code !~ '[0-9]{7}'),
  screen text not null check (screen ~ '^[a-z0-9_./\[\]-]{1,80}$' and screen !~ '[0-9]{7}'),
  version text not null check (version ~ '^[a-z0-9.-]{1,12}$'),
  count bigint not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  unique nulls not distinct (tenant_id, code, screen, version)
);
create index app_errors_last_idx on public.app_errors (last_at desc);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from public, anon, authenticated, service_role;

-- العربة بتتعرف من المستخدم أو من العميل أو من الرابط، اللي موجود منهم.
-- 100 خطأ مختلف لكل عربة، والزيادة تتجمع في صف واحد (too_many): جهاز خربان ما يملاش الجدول
create or replace function public.log_app_error(p_code text, p_screen text, p_version text, p_user uuid default null, p_tenant uuid default null, p_slug text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_code text := p_code; v_screen text := p_screen;
begin
  v_tenant := coalesce(
    (select m.tenant_id from public.memberships m where m.user_id = p_user order by m.active desc limit 1),
    (select t.id from public.tenants t where t.id = p_tenant),
    (select t.id from public.tenants t where t.slug = p_slug));
  if not exists (select 1 from public.app_errors e where e.tenant_id is not distinct from v_tenant and (e.code, e.screen, e.version) = (p_code, p_screen, p_version)) then
    perform pg_advisory_xact_lock(hashtextextended('app_errors:' || coalesce(v_tenant::text, ''), 0));
    delete from public.app_errors e where e.last_at < now() - interval '90 days';
    if (select count(*) from public.app_errors e where e.tenant_id is not distinct from v_tenant) >= 100 then v_code := 'too_many'; v_screen := '-'; end if;
  end if;
  insert into public.app_errors as e (tenant_id, code, screen, version) values (v_tenant, v_code, v_screen, p_version)
  on conflict (tenant_id, code, screen, version) do update set count = e.count + 1, last_at = now();
end $$;

-- للمطوّر: آخر كام يوم، واللي في البيع والدفع والتقفيل فوق
create or replace function public.platform_errors(p_days int default 7) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.critical desc, x.last_at desc), '[]') from (
      select e.id, e.tenant_id, t.name tenant, e.code, e.screen, e.version, e.count, e.first_at, e.last_at,
        e.screen in ('place_order', 'pay_order', 'close_shift', 'open_shift', 'cancel_order', 'refund_order', 'edit_order', '/t/[slug]/order', '/t/[slug]/shift') critical
      from public.app_errors e left join public.tenants t on t.id = e.tenant_id
      where e.last_at > now() - make_interval(days => least(greatest(p_days, 1), 90))
      order by critical desc, e.last_at desc limit 200) x);
end $$;

-- ---------- 2) حد المحاولات ----------
-- المفتاح HMAC من السيرفر (IP أو جهاز أو إيميل + IP)، فالجدول ما فيهوش عنوان حد.
-- الموظفين كلهم على نفس النت، وشركات الاتصالات بتشارك العنوان: واسع على الـ IP وضيق على الجهاز
create table public.rate_limits (
  scope text not null,
  key text not null check (key ~ '^[0-9a-f]{64}$'),
  count int not null default 0,
  window_ends timestamptz not null,
  primary key (scope, key)
);
create index rate_limits_ends_idx on public.rate_limits (window_ends);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from public, anon, authenticated, service_role;

-- المحاولة بتتحسب قبل ما تحصل (عشان 100 محاولة في نفس اللحظة ما تعدّيش)، والناجحة بترجع بـ p_add = -1.
-- بيرجّع وقت الفك لو عدّى الحد، وإلا null
create or replace function public.hit_rate_limit(p_scope text, p_key text, p_add int default 1) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_max int; v_window interval; r public.rate_limits;
begin
  select x.m, x.w into v_max, v_window from (values
    ('code_ip', 60, interval '1 hour'), ('code_email', 5, interval '15 minutes'),      -- إرسال كود الدخول
    ('verify_ip', 100, interval '15 minutes'), ('verify_email', 10, interval '15 minutes'), -- تجربة الكود
    ('signup_ip', 20, interval '1 day'),                                                -- عربات جديدة
    ('pin_ip', 60, interval '15 minutes'), ('pin_device', 20, interval '15 minutes')    -- رمز الموظف، فوق حد الـ 5 لكل موظف
  ) x(s, m, w) where x.s = p_scope;
  if v_max is null or p_add not in (-1, 1) then raise exception 'invalid_kind'; end if;
  if p_add = -1 then
    update public.rate_limits l set count = greatest(l.count - 1, 0) where l.scope = p_scope and l.key = p_key and l.window_ends > now();
    return null;
  end if;
  delete from public.rate_limits l where l.window_ends < now() - interval '1 day';
  insert into public.rate_limits as l (scope, key, count, window_ends) values (p_scope, p_key, 1, now() + v_window)
  on conflict (scope, key) do update set
    count = case when l.window_ends <= now() then 1 else least(l.count + 1, v_max + 1) end,
    window_ends = case when l.window_ends <= now() then now() + v_window else l.window_ends end
  returning * into r;
  return case when r.count > v_max then r.window_ends end;
end $$;

-- ---------- 3) «فاتورة»: انتهاء الشهادة، وإيقاف الربط ----------
alter table public.einvoice_keys add column expires_at timestamptz; -- من الشهادة نفسها. فاضي = اتربطت قبل العمود ده

drop function public.einvoice_save_keys(uuid, uuid, text);
create function public.einvoice_save_keys(p_tenant uuid, p_unit uuid, p_sealed text, p_expires timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- نفس الوحدة اللي اتشفّر عليها المفتاح، وإلا مفتاح بيئة قديمة يتحط على بيئة جديدة
  perform 1 from public.einvoice_links l where l.tenant_id = p_tenant and l.unit_id = p_unit for update;
  if not found then raise exception 'einvoice_unit_changed'; end if;
  insert into public.einvoice_keys (tenant_id, unit_id, sealed, expires_at) values (p_tenant, p_unit, p_sealed, p_expires)
  on conflict (tenant_id) do update set unit_id = excluded.unit_id, sealed = excluded.sealed, expires_at = excluded.expires_at, updated_at = now();
  update public.einvoice_queue q set next_attempt_at = now() where q.unit_id = p_unit and q.status in ('queued', 'sealed'); -- المفتاح اتصلح: ما نستناش
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id) values (p_tenant, auth.uid(), 'save_keys', 'einvoice', p_tenant::text);
end $$;

drop function public.einvoice_set_state(uuid, text);
create function public.einvoice_set_state(p_tenant uuid, p_state text, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.einvoice_links;
begin
  select * into l from public.einvoice_links x where x.tenant_id = p_tenant for update;
  if not found then raise exception 'einvoice_not_linked'; end if;
  if p_state is null or p_state not in ('active', 'paused') then raise exception 'einvoice_bad_state'; end if;
  if p_state = 'paused' and l.state = 'pending' then raise exception 'einvoice_bad_state'; end if;
  if p_state = 'active' then
    if not exists (select 1 from public.einvoice_keys k where k.tenant_id = p_tenant and k.unit_id = l.unit_id) then raise exception 'einvoice_keys_missing'; end if;
    if not exists (select 1 from public.tenants t where t.id = p_tenant and t.vat_number is not null) then raise exception 'vat_number_missing'; end if;
  end if;
  update public.einvoice_links set state = p_state, linked_at = coalesce(linked_at, case when p_state = 'active' then now() end), updated_at = now() where tenant_id = p_tenant;
  if p_state = 'active' then
    update public.einvoice_queue q set next_attempt_at = now() where q.unit_id = l.unit_id and q.status in ('queued', 'sealed');
  end if;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, auth.uid(), 'state', 'einvoice', p_tenant::text,
          jsonb_strip_nulls(jsonb_build_object('from', l.state, 'to', p_state, 'environment', l.environment, 'reason', p_reason)));
end $$;

drop function public.einvoice_finish(uuid, uuid, uuid, text, text);
create function public.einvoice_finish(p_tenant uuid, p_actor uuid, p_unit uuid, p_vat text, p_sealed text, p_expires timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.einvoice_links;
begin
  select * into l from public.einvoice_links x where x.tenant_id = p_tenant for update;
  if l.state is distinct from 'pending' then raise exception 'einvoice_already_linked'; end if;
  if not exists (select 1 from public.memberships m where m.tenant_id = p_tenant and m.user_id = p_actor and m.role = 'owner' and m.active) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from public.tenants t where t.id = p_tenant and t.vat_number = p_vat for share;
  if not found then raise exception 'einvoice_vat_changed'; end if;
  perform public.einvoice_save_keys(p_tenant, p_unit, p_sealed, p_expires);
  perform public.einvoice_set_state(p_tenant, 'active');
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, p_actor, 'linked', 'einvoice', p_tenant::text, jsonb_build_object('environment', l.environment));
end $$;

-- كل العربات المربوطة وشهادة كل واحدة: expired · week (7 أيام) · month (30) · unknown · ok
create or replace function public.platform_einvoice_links(p_tenant uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.expires_at nulls first), '[]') from (
      select t.id, t.name, l.environment, l.state, k.expires_at,
        case when k.expires_at is null then 'unknown' when k.expires_at <= now() then 'expired'
             when k.expires_at <= now() + interval '7 days' then 'week' when k.expires_at <= now() + interval '30 days' then 'month' else 'ok' end cert,
        (select count(*) from public.einvoice_queue q where q.unit_id = l.unit_id and q.status in ('queued', 'sealed')) waiting
      from public.einvoice_links l join public.tenants t on t.id = l.tenant_id
      left join public.einvoice_keys k on k.tenant_id = l.tenant_id and k.unit_id = l.unit_id
      where l.state in ('active', 'paused') and (p_tenant is null or l.tenant_id = p_tenant)) x);
end $$;

create or replace function public.platform_einvoice_state(p_tenant uuid, p_pause boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200); v_state text;
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'reason_required'; end if;
  select l.state into v_state from public.einvoice_links l where l.tenant_id = p_tenant for update;
  -- «رجّعه» لربط اتوقف بس: أول تفعيل بييجي من تسجيل المالك
  if v_state is null or v_state = 'pending' then raise exception 'einvoice_not_linked'; end if;
  if v_state = (case when p_pause then 'paused' else 'active' end) then return; end if;
  perform public.einvoice_set_state(p_tenant, case when p_pause then 'paused' else 'active' end, v_reason);
end $$;

-- ---------- 4) خصوصية العميل ----------
alter table public.customers add column erased_at timestamptz;

-- صف العميل بيفضل من غير هوية (عدد العملاء والإجماليات ما تتغيرش)، وما ينفعش حد يرجّع له هوية
create or replace function app.customer_stay_erased() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.erased_at is distinct from old.erased_at or num_nonnulls(new.plate, new.phone, new.car_type, new.car_color) > 0 then raise exception 'not_found'; end if;
  return new;
end $$;
create trigger customers_stay_erased before update on public.customers for each row when (old.erased_at is not null) execute function app.customer_stay_erased();

create or replace function public.erase_customer(p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.customers; v_orders int;
begin
  select * into c from public.customers x where x.id = p_customer for update;
  if not found or not app.is_owner(c.tenant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if c.erased_at is not null then return; end if;
  if exists (select 1 from public.orders o where o.customer_id = c.id and o.status not in ('delivered', 'cancelled')) then raise exception 'customer_has_open_order'; end if;

  update public.order_items i set note = null from public.orders o where o.customer_id = c.id and i.order_id = o.id and i.note is not null;
  update public.orders o set plate = null, phone = null, car_type = null, car_color = null, note = null where o.customer_id = c.id;
  get diagnostics v_orders = row_count;
  -- طلب اترفض رفعه: نسخته الكاملة محفوظة عند المدير، وفيها نفس البيانات
  update public.rejected_orders r set payload = r.payload - array['plate', 'phone', 'car_type', 'car_color', 'label', 'note']
  where r.tenant_id = c.tenant_id and (app.normalize_plate(r.payload ->> 'plate') = c.plate or trim(r.payload ->> 'phone') = c.phone);
  update public.customers set plate = null, phone = null, car_type = null, car_color = null, erased_at = now() where id = c.id;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (c.tenant_id, auth.uid(), 'erase', 'customer', c.id::text, jsonb_build_object('orders', v_orders));
end $$;

-- بحث المالك باللوحة أو الجوال. من غير بحث = آخر العملاء
create or replace function public.find_customers(p_tenant uuid, p_query text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := coalesce(app.normalize_plate(p_query), '');
begin
  if not app.is_owner(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.last_order_at desc nulls last), '[]') from (
      select c.id, c.plate, concat_ws(' · ', c.car_type, c.car_color) car, c.phone, c.orders_count, c.total_paid, c.last_order_at
      from public.customers c
      where c.tenant_id = p_tenant and c.erased_at is null and (v_q = '' or strpos(coalesce(c.plate, ''), v_q) > 0 or strpos(coalesce(c.phone, ''), v_q) > 0)
      order by c.last_order_at desc nulls last limit 20) x);
end $$;

-- ---------- 5) الصلاحيات ----------
revoke execute on function app.customer_stay_erased() from public, anon, authenticated;
revoke execute on function public.log_app_error(text, text, text, uuid, uuid, text), public.hit_rate_limit(text, text, int),
  public.einvoice_save_keys(uuid, uuid, text, timestamptz), public.einvoice_set_state(uuid, text, text),
  public.einvoice_finish(uuid, uuid, uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.log_app_error(text, text, text, uuid, uuid, text), public.hit_rate_limit(text, text, int),
  public.einvoice_save_keys(uuid, uuid, text, timestamptz), public.einvoice_set_state(uuid, text, text),
  public.einvoice_finish(uuid, uuid, uuid, text, text, timestamptz) to service_role;
revoke execute on function public.platform_errors(int), public.platform_einvoice_links(uuid), public.platform_einvoice_state(uuid, boolean, text),
  public.erase_customer(uuid), public.find_customers(uuid, text) from public, anon;
grant execute on function public.platform_errors(int), public.platform_einvoice_links(uuid), public.platform_einvoice_state(uuid, boolean, text),
  public.erase_customer(uuid), public.find_customers(uuid, text) to authenticated;
