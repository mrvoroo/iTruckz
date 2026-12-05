-- =====================================================================
-- iTruckz — الأسبوع 2: قوالب المنيو، دخول الموظف بالـ PIN، الأجهزة
-- =====================================================================

-- ---------- قوالب المنيو حسب نوع النشاط ----------
-- منتجات جاهزة تنزل وقت التسجيل، والمالك يعدّل الأسعار بعدين.
-- التكلفة تقديرية (~35% من السعر) عشان تقرير الربح يشتغل من أول يوم.
create or replace function app.seed_menu(p_tenant uuid, p_type app.business_type) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_cat uuid;
  v_count int := 0;
  c record;
  p record;
begin
  for c in
    select * from (values
      ('coffee', 1, 'قهوة حارة'), ('coffee', 2, 'قهوة باردة'),
      ('tea_karak', 1, 'شاي وكرك'), ('tea_karak', 2, 'سناكس'),
      ('juice', 1, 'عصيرات'), ('juice', 2, 'كوكتيلات'),
      ('burger', 1, 'برجر'), ('burger', 2, 'جانبي'), ('burger', 3, 'مشروبات'),
      ('desserts', 1, 'حلا'), ('desserts', 2, 'مشروبات')
    ) as t(btype, sort, name)
    where t.btype = p_type::text
    order by t.sort
  loop
    insert into public.categories (tenant_id, name, sort) values (p_tenant, c.name, c.sort) returning id into v_cat;
    for p in
      select * from (values
        ('coffee', 1, 1, 'قهوة سعودية', 5.00, true),
        ('coffee', 1, 2, 'أمريكانو', 10.00, true),
        ('coffee', 1, 3, 'لاتيه', 14.00, true),
        ('coffee', 1, 4, 'كابتشينو', 14.00, true),
        ('coffee', 1, 5, 'سبانش لاتيه', 16.00, false),
        ('coffee', 2, 1, 'آيس لاتيه', 15.00, true),
        ('coffee', 2, 2, 'آيس سبانش لاتيه', 17.00, false),
        ('coffee', 2, 3, 'كولد برو', 16.00, true),
        ('tea_karak', 1, 1, 'كرك', 3.00, true),
        ('tea_karak', 1, 2, 'كرك زعفران', 5.00, true),
        ('tea_karak', 1, 3, 'شاي عدني', 3.00, true),
        ('tea_karak', 1, 4, 'شاي حليب', 3.00, true),
        ('tea_karak', 1, 5, 'شاي جمر', 4.00, true),
        ('tea_karak', 1, 6, 'شاي أخضر', 3.00, true),
        ('tea_karak', 2, 1, 'كيكة', 4.00, false),
        ('tea_karak', 2, 2, 'سمبوسة', 2.00, false),
        ('juice', 1, 1, 'برتقال', 10.00, false),
        ('juice', 1, 2, 'ليمون نعناع', 9.00, true),
        ('juice', 1, 3, 'مانجو', 12.00, false),
        ('juice', 1, 4, 'فراولة', 12.00, false),
        ('juice', 2, 1, 'كوكتيل فواكه', 14.00, false),
        ('juice', 2, 2, 'أفوكادو', 15.00, false),
        ('burger', 1, 1, 'برجر لحم', 22.00, false),
        ('burger', 1, 2, 'تشيز برجر', 25.00, false),
        ('burger', 1, 3, 'برجر دجاج', 20.00, false),
        ('burger', 2, 1, 'بطاطس', 8.00, false),
        ('burger', 2, 2, 'بطاطس بالجبن', 12.00, false),
        ('burger', 3, 1, 'مشروب غازي', 4.00, false),
        ('burger', 3, 2, 'ماء', 2.00, false),
        ('desserts', 1, 1, 'كنافة', 15.00, false),
        ('desserts', 1, 2, 'لقيمات', 12.00, false),
        ('desserts', 1, 3, 'وافل', 15.00, false),
        ('desserts', 1, 4, 'كريب نوتيلا', 16.00, false),
        ('desserts', 1, 5, 'تشيز كيك', 18.00, false),
        ('desserts', 2, 1, 'قهوة', 8.00, true),
        ('desserts', 2, 2, 'شاي', 3.00, true)
      ) as t(btype, cat_sort, sort, name, price, has_sugar)
      where t.btype = p_type::text and t.cat_sort = c.sort
      order by t.sort
    loop
      insert into public.products (tenant_id, category_id, name, price, cost, has_sugar, sort)
      values (p_tenant, v_cat, p.name, p.price, round(p.price * 0.35, 2), p.has_sugar, p.sort);
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end $$;
revoke execute on function app.seed_menu(uuid, app.business_type) from public, anon, authenticated;

-- التسجيل ينزّل قالب المنيو حسب النشاط
create or replace function public.create_tenant(p_name text, p_slug text, p_business_type app.business_type, p_display_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  -- حساب واحد = عميل واحد (المالك يضيف عربات داخل نفس الحساب)
  if exists (select 1 from public.memberships m where m.user_id = auth.uid()) then
    raise exception 'already_member' using errcode = '23505';
  end if;
  p_slug := lower(trim(p_slug));
  if not public.slug_available(p_slug) then raise exception 'slug_unavailable' using errcode = '23505'; end if;
  insert into public.tenants (name, slug, business_type) values (trim(p_name), p_slug, p_business_type) returning id into v_tenant;
  insert into public.trucks (tenant_id, name) values (v_tenant, 'العربة 1');
  insert into public.memberships (tenant_id, user_id, display_name, role) values (v_tenant, auth.uid(), trim(p_display_name), 'owner');
  perform app.seed_menu(v_tenant, p_business_type);
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id) values (v_tenant, auth.uid(), 'create', 'tenant', v_tenant::text);
  return v_tenant;
end $$;

-- ---------- دخول الموظف بالـ PIN ----------
-- عداد المحاولات الغلط لكل موظف على كل جهاز. السيرفر بس (service role) يقرا ويكتب.
create table public.pin_attempts (
  membership_id uuid not null references public.memberships (id) on delete cascade,
  device_id uuid not null references public.devices (id) on delete cascade,
  failed int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (membership_id, device_id)
);
alter table public.pin_attempts enable row level security;
revoke all on public.pin_attempts from anon, authenticated;

-- يرجّع وقت فك القفل لو الموظف مقفول، وإلا null
create or replace function public.pin_locked_until(p_membership uuid, p_device uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select a.locked_until from public.pin_attempts a
  where a.membership_id = p_membership and a.device_id = p_device and a.locked_until > now()
$$;

-- يسجّل نتيجة المحاولة: 5 غلط ورا بعض = قفل 15 دقيقة. يرجّع وقت فك القفل (أو null).
create or replace function public.register_pin_result(p_membership uuid, p_device uuid, p_ok boolean) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_row public.pin_attempts;
begin
  if p_ok then
    delete from public.pin_attempts where membership_id = p_membership and device_id = p_device;
    update public.devices set last_seen_at = now() where id = p_device;
    return null;
  end if;
  insert into public.pin_attempts (membership_id, device_id, failed) values (p_membership, p_device, 1)
  on conflict (membership_id, device_id) do update
    set failed = case when public.pin_attempts.locked_until is not null and public.pin_attempts.locked_until <= now()
                      then 1 else public.pin_attempts.failed + 1 end,
        locked_until = case when public.pin_attempts.locked_until <= now() then null else public.pin_attempts.locked_until end,
        updated_at = now()
  returning * into v_row;
  if v_row.failed >= 5 then
    update public.pin_attempts set locked_until = now() + interval '15 minutes', failed = 0
    where membership_id = p_membership and device_id = p_device
    returning * into v_row;
  end if;
  return v_row.locked_until;
end $$;

revoke execute on function public.pin_locked_until(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.register_pin_result(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function app.seed_menu(uuid, app.business_type), public.pin_locked_until(uuid, uuid),
  public.register_pin_result(uuid, uuid, boolean) to service_role;

-- الجهاز ينشال بس (revoked_at)، والأدمن ما يقدر يغيّر الـ token
revoke update on public.devices from authenticated;
grant update (name, revoked_at) on public.devices to authenticated;
