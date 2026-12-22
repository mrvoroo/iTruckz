-- نسخة التجربة الأونلاين بس. مش migration، وممنوع يتشغّل على الموقع التجريبي ولا الحقيقي: بيمسح كل العربات.
-- محتاج قبله tests.seed_history من supabase/tests/reports_seed.sql
create schema if not exists demo;
-- الـ API بيرفض update من غير where، وفي seed_history واحدة على جدول مؤقت. بنعدّلها هنا بس، وملف الاختبارات زي ما هو
do $$ declare f text := pg_get_functiondef('tests.seed_history(uuid, int, int)'::regprocedure); begin
  if f not like '%interval ''5 minutes'' end where true;%' then
    f := replace(f, 'interval ''5 minutes'' end;', 'interval ''5 minutes'' end where true;');
    if f not like '%end where true;%' then raise exception 'seed_history اتغيرت، راجع التعديل ده'; end if;
    execute f;
  end if;
end $$;
revoke all on schema demo from public, anon, authenticated;
revoke all on schema tests from public, anon, authenticated;

create or replace function demo.new_user(p_name text, p_password text) returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_email text := p_name || '@demo.local';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new, email_change_token_current, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, extensions.crypt(coalesce(p_password, gen_random_uuid()::text), extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, 'email', jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), now(), now());
  return v_id;
end $$;

-- نفس بيانات scripts/demo/data.mjs. بيمسح كل العربات (واللي اتسجّل وقت التجربة) ويبدأ من جديد. المطوّر بيفضل عشان تطبيق المصادقة ما يتربطش تاني
create or replace function public.demo_reset(p_pepper text, p_device_hash text) returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_user uuid; v_dev uuid; v_tenant uuid; v_truck uuid; s record;
begin
  perform pg_advisory_xact_lock(hashtext('demo_reset'));
  delete from public.tenants where true;
  delete from auth.users where email is distinct from 'developer@demo.local';
  select id into v_dev from auth.users where email = 'developer@demo.local';
  if v_dev is null then
    v_dev := demo.new_user('developer', null);
    insert into public.platform_admins (user_id) values (v_dev);
  end if;

  v_owner := demo.new_user('owner', null);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  v_tenant := public.create_tenant('كرك التجربة', 'karak-demo', 'tea_karak', 'المالك', 'الرياض');
  select id into v_truck from public.trucks where tenant_id = v_tenant;
  delete from public.products where tenant_id = v_tenant;
  delete from public.categories where tenant_id = v_tenant;
  insert into public.products (tenant_id, name, price, cost, sort)
  select v_tenant, name, price, cost, n - 1 from unnest(array['كرك', 'كرك زعفران', 'شاي أحمر', 'قهوة عربية', 'لاتيه', 'برجر لحم', 'بطاطس', 'موية'],
    array[5, 7, 3, 8, 14, 24, 9, 2]::numeric[], array[1.2, 1.8, 0.6, 2.5, 4.2, 11, 2.8, 0.5]::numeric[]) with ordinality x(name, price, cost, n);
  perform public.save_option_group(v_tenant, jsonb_build_object('name', 'الحجم', 'min_pick', 1, 'max_pick', 1,
    'options', '[{"name": "وسط", "price": 0, "cost": 0}, {"name": "كبير", "price": 3, "cost": 0.8}]'::jsonb,
    'products', (select jsonb_agg(id) from public.products where tenant_id = v_tenant and name in ('كرك', 'كرك زعفران', 'لاتيه'))));
  perform public.save_option_group(v_tenant, jsonb_build_object('name', 'إضافات', 'min_pick', 0, 'max_pick', 2,
    'options', '[{"name": "جبن", "price": 3, "cost": 1}, {"name": "لحم زيادة", "price": 8, "cost": 4}]'::jsonb,
    'products', (select jsonb_agg(id) from public.products where tenant_id = v_tenant and name = 'برجر لحم')));

  for s in select * from (values ('manager', 'admin', 'ريم'), ('seller', 'runner', 'سالم'), ('kitchen', 'kitchen', 'ماجد')) x(key, role, name) loop
    v_user := demo.new_user(s.key, null);
    update auth.users set encrypted_password = extensions.crypt(encode(extensions.hmac(v_user || ':1234', p_pepper, 'sha256'), 'hex'), extensions.gen_salt('bf')) where id = v_user; -- زي src/lib/pin.ts
    insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
    select v_tenant, v_user, s.name, m.role, case when s.role = 'admin' then null else v_truck end from jsonb_populate_record(null::public.memberships, jsonb_build_object('role', s.role)) m;
  end loop;
  insert into public.devices (tenant_id, truck_id, name, token_hash) values (v_tenant, v_truck, 'جهاز التجربة', p_device_hash);
  perform tests.seed_history(v_tenant, 45, 40);
  -- seed_history ما بتكتبهمش في الملخص، فشاشة الوردية كانت تعرض «المفروض 0»
  update public.shifts set summary = summary || jsonb_build_object('expected_cash', expected_cash, 'counted_cash', counted_cash) where tenant_id = v_tenant and closed_at is not null;
end $$;
revoke all on function public.demo_reset(text, text) from public, anon, authenticated;
grant execute on function public.demo_reset(text, text) to service_role;
alter role service_role set statement_timeout = '60s'; -- البذر بياخد أكتر من حد الـ API العادي
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
