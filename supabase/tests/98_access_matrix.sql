-- =====================================================================
-- المرحلة 3: العزل وجدول «كل دور × كل جدول وكل دالة».
-- بيقرا الجداول والدوال من الداتابيز نفسها: أي جدول أو دالة جديدة من غير سطر هنا = فشل.
-- لو فشل عندك: زوّد سطر في tests.tbl أو tests.fn باللي المفروض يحصل، وصف واحد في «بيانات» لو الجدول فاضي.
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

-- ---------- 1) عميلين كاملين: عربتين وكل الأدوار، وصف واحد على الأقل في كل جدول ----------
create temp table who (role text primary key, uid uuid, aal text default 'aal1');
insert into who (role, uid) values
  ('owner', '98000000-0000-0000-0000-000000000001'), ('admin', '98000000-0000-0000-0000-000000000002'),
  ('runner', '98000000-0000-0000-0000-000000000003'), ('kitchen', '98000000-0000-0000-0000-000000000004'),
  ('runner2', '98000000-0000-0000-0000-000000000005'), -- نفس العميل، عربة تانية
  ('ex', '98000000-0000-0000-0000-000000000006'),      -- أدمن اتوقف
  ('stranger', '98000000-0000-0000-0000-000000000007'), -- مالك عميل تاني
  ('platform', '98000000-0000-0000-0000-000000000008'),
  ('platform1', '98000000-0000-0000-0000-000000000008'); -- المطوّر من غير كود المصادقة
update who set aal = 'aal2' where role = 'platform';
insert into auth.users (id, email) select distinct uid, uid || '@matrix.test' from who;
insert into public.platform_admins (user_id) select uid from who where role = 'platform';

create or replace function tests.be(p_role text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, false) from who where role = p_role $$;
create or replace function tests.mid(n int) returns uuid language sql immutable as $$ select ('98000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid $$;

create temp table m (t uuid, k uuid, k2 uuid, t2 uuid);
create temp table mv (name text primary key, id uuid);

create or replace function tests.fill_matrix() returns void language plpgsql as $$
declare v_t uuid; v_k uuid; v_k2 uuid; v_t2 uuid; v_p uuid := tests.mid(900); s public.shifts; s2 public.shifts; x uuid; n int;
  item jsonb := jsonb_build_array(jsonb_build_object('product_id', tests.mid(900), 'qty', 2));
begin
  perform tests.be('stranger');
  perform public.create_tenant('عربة الجيران', 'matrix-b', 'coffee', 'الجار');
  perform tests.be('owner');
  perform public.create_tenant('عربة الجدول', 'matrix-a', 'tea_karak', 'المالك');
  select id into v_t from public.tenants where slug = 'matrix-a';
  select id into v_t2 from public.tenants where slug = 'matrix-b';
  select id into v_k from public.trucks where tenant_id = v_t;
  insert into public.trucks (tenant_id, name) values (v_t, 'التانية') returning id into v_k2;
  insert into m values (v_t, v_k, v_k2, v_t2);
  insert into public.memberships (tenant_id, user_id, display_name, role, truck_id, active)
  select v_t, uid, role, case role when 'runner2' then 'runner' when 'ex' then 'admin' else role end::app.member_role,
    case role when 'runner' then v_k when 'kitchen' then v_k when 'runner2' then v_k2 end, role <> 'ex'
  from who where role in ('admin', 'runner', 'kitchen', 'runner2', 'ex');
  insert into public.products (id, tenant_id, name, price, cost) values (v_p, v_t, 'صنف الجدول', 10, 4);
  insert into public.bank_accounts (tenant_id, label, account) values (v_t, 'الراجحي', 'SA0380000000608010167519');
  insert into public.locations (tenant_id, truck_id, name) values (v_t, v_k, 'الممشى'), (v_t, v_k2, 'البوليفارد');
  insert into public.devices (id, tenant_id, truck_id, name, token_hash) values (tests.mid(901), v_t, v_k, 'جوال', 'matrix-1'), (tests.mid(902), v_t, v_k2, 'جوال 2', 'matrix-2');
  insert into public.pin_attempts (membership_id, device_id, failed) select id, tests.mid(901), 1 from public.memberships where tenant_id = v_t and role = 'kitchen';
  insert into public.subscriptions (tenant_id, plan, period_start, period_end, amount, method) values (v_t, 'pro', current_date, current_date + 30, 199, 'cash');
  update public.tenants set vat_number = '310122393500003' where id = v_t;
  perform public.set_alert_rules(v_t, '{"shortage_limit": 11}');

  -- العربة التانية: وردية وبيع
  s2 := public.open_shift(v_t, v_k2, 50);
  perform public.place_order(v_t, jsonb_build_object('id', tests.mid(20), 'truck_id', v_k2, 'plate', 'ب ب ب 2', 'paid', true, 'payment_method', 'cash', 'items', item));
  perform public.add_cash_movement(s2.id, 'in', 5, null, 'فكّة');

  -- العربة الأولى: وردية مقفولة ووردية مفتوحة، وطلب في كل حالة
  s := public.open_shift(v_t, v_k, 100);
  perform public.place_order(v_t, jsonb_build_object('id', tests.mid(1), 'truck_id', v_k, 'paid', true, 'payment_method', 'cash', 'items', item));
  perform public.close_shift(s.id, 120);
  insert into mv values ('closed_shift', s.id);
  s := public.open_shift(v_t, v_k, 120);
  insert into mv values ('shift', s.id);
  for n in 2..7 loop
    perform public.place_order(v_t, jsonb_build_object('id', tests.mid(n), 'truck_id', v_k, 'plate', 'أ أ أ 1', 'phone', '0500000001',
      'paid', n in (3, 5, 6, 7), 'payment_method', case when n in (3, 5, 6, 7) then 'cash' else 'later' end, 'items', item));
  end loop;
  for n in 5..7 loop perform public.advance_order(tests.mid(n), 'ready'); perform public.advance_order(tests.mid(n), 'delivered'); end loop;
  perform public.issue_invoice(tests.mid(6)); perform public.issue_invoice(tests.mid(7));
  perform public.refund_order(tests.mid(7), 'تجربة');
  insert into mv values ('movement', (public.add_cash_movement(s.id, 'expense', 7, 'gas', 'غاز')).id);
  perform public.report_rejected(v_t, jsonb_build_object('id', tests.mid(30), 'truck_id', v_k, 'client_total', 20), 'تجربة');

  -- اختيارات وخصم وتعديل، في العربتين
  x := public.save_option_group(v_t, jsonb_build_object('name', 'إضافات', 'min_pick', 0, 'max_pick', 2, 'ask', true, 'products', jsonb_build_array(v_p),
    'options', jsonb_build_array(jsonb_build_object('name', 'جبن', 'price', 2, 'cost', 1))));
  insert into mv values ('group', x);
  for n in 40..41 loop
    perform public.place_order(v_t, jsonb_build_object('id', tests.mid(n), 'truck_id', case n when 40 then v_k else v_k2 end, 'payment_method', 'later',
      'items', jsonb_build_array(jsonb_build_object('product_id', v_p, 'qty', 3, 'options', (select jsonb_agg(o.id) from public.options o where o.group_id = x)))));
    perform public.edit_order(tests.mid(n), (select jsonb_build_array(jsonb_build_object('item_id', i.id, 'qty', 2)) from public.order_items i where i.order_id = tests.mid(n)), 'تجربة');
    perform public.discount_order(tests.mid(n), '{"kind": "percent", "value": 5, "reason": "تجربة"}');
  end loop;
  perform public.approve_discount(v_t, tests.mid(2), 'percent', 50, 10, (select uid from who where role = 'runner'), (select z.id from public.memberships z where z.tenant_id = v_t and z.role = 'owner'));

  -- مخزون: صنف وعدّ وشراء وهدر في العربتين
  x := public.save_stock_item(v_t, jsonb_build_object('name', 'كوب', 'pack_size', 50, 'pack_price', 10, 'usage', jsonb_build_array(jsonb_build_object('product_id', v_p, 'qty', 1))));
  insert into mv values ('stock', x);
  for n in 50..51 loop
    perform public.count_stock(tests.mid(n), case n when 50 then v_k else v_k2 end, jsonb_build_array(jsonb_build_object('item_id', x, 'packs', 1, 'units', 20)));
    perform public.buy_stock(tests.mid(n + 10), case n when 50 then v_k else v_k2 end, x, 1, 10, false);
  end loop;

  insert into public.einvoice_links (tenant_id, state, linked_at, environment, seller_id, street, building_no, district, city, postal_code)
  values (v_t, 'active', now(), 'sandbox', '1010010000', 'شارع', '1234', 'حي', 'الرياض', '12345') returning unit_id into x;
  insert into public.einvoice_keys (tenant_id, unit_id, sealed) values (v_t, x, 'v1.a.b.c');
  insert into public.einvoice_queue (tenant_id, unit_id, invoice_id, due_at) select v_t, x, i.id, now() from public.invoices i where i.tenant_id = v_t limit 1;
  perform public.log_app_error('40p01', 'pay_order', 'dev', null, v_t);
  perform public.hit_rate_limit('pin_ip', repeat('a', 64));
  insert into mv select 'customer', id from public.customers where tenant_id = v_t and plate = 'أأأ1';
  insert into public.customers (tenant_id, plate) values (v_t, 'مسح1') returning id into x;
  insert into mv values ('customer2', x);
  insert into mv select 'alert', id from public.alerts where tenant_id = v_t limit 1;
  insert into mv select 'product', v_p union all select 'reject', tests.mid(30);
  insert into mv select 'member', id from public.memberships where tenant_id = v_t and role = 'kitchen';
end $$;
select tests.fill_matrix();
grant select on m, mv to authenticated, anon;

-- ---------- 2) الجداول ----------
-- لكل دور حروف: R يقرا كل صفوف عميله، r جزء منها (عربته أو صفه)، I يضيف، U يعدّل، D يمسح، - ولا حاجة.
-- الغريب والموقوف مش مكتوبين: لازم «-» دايماً على صفوف العميل ده.
create or replace function tests.expected_tables() returns table (tbl text, owner text, admin text, runner text, kitchen text) language sql as $$ values
  ('alert_rules',      'R',    'R',    '-',  '-'),
  ('alerts',           'R',    'R',    '-',  '-'),
  ('app_errors',       '-',    '-',    '-',  '-'),
  ('audit_log',        'R',    'R',    '-',  '-'),
  ('bank_accounts',    'RIUD', 'RIUD', 'R',  'R'),
  ('cash_movements',   'R',    'R',    'r',  '-'),
  ('categories',       'RIUD', 'RIUD', 'R',  'R'),
  ('credit_notes',     'R',    'R',    'R',  '-'),
  ('customers',        'RD',   'RD',   'R',  '-'),
  ('devices',          'RIU',  'RIU', '-',  '-'),
  ('discount_approvals', 'R',  'R',    '-',  '-'),
  ('einvoice_keys',    '-',    '-',    '-',  '-'),
  ('einvoice_links',   '-',    '-',    '-',  '-'),
  ('einvoice_queue',   '-',    '-',    '-',  '-'),
  ('expenses',         'RIUD', 'RIUD', '-',  '-'),
  ('invoice_counters', '-',    '-',    '-',  '-'),
  ('invoices',         'R',    'R',    'R',  '-'),
  ('locations',        'RIU',  'RIU',  'R',  'R'),
  ('memberships',      'RIUD', 'RIUD', 'R',  'R'),
  ('option_groups',    'R',    'R',    'R',  'R'),
  ('option_prices',    'R',    'R',    '-',  '-'),
  ('options',          'R',    'R',    'R',  'R'),
  ('order_counters',   '-',    '-',    '-',  '-'),
  ('order_discounts',  'R',    'R',    'r',  'r'),
  ('order_item_options', 'R',  'R',    'r',  'r'),
  ('order_items',      'R',    'R',    'r',  'r'),
  ('order_removals',   'R',    'R',    'r',  'r'),
  ('orders',           'R',    'R',    'r',  'r'),
  ('payments',         'R',    'R',    '-',  '-'),
  ('pin_attempts',     '-',    '-',    '-',  '-'),
  ('platform_admins',  '-',    '-',    '-',  '-'),
  ('product_option_groups', 'R', 'R',  'R',  'R'),
  ('product_prices',   'R',    'R',    '-',  '-'),
  ('products',         'RIUD', 'RIUD', 'R',  'R'),
  ('rate_limits',      '-',    '-',    '-',  '-'),
  ('rejected_orders',  'R',    'R',    '-',  '-'),
  ('reserved_slugs',   'R',    'R',    'R',  'R'),
  ('shifts',           'R',    'R',    'r',  '-'),
  ('stock_count_lines', 'R',   'R',    '-',  '-'),
  ('stock_counts',     'R',    'R',    'r',  '-'),
  ('stock_items',      'R',    'R',    'R',  '-'),
  ('stock_moves',      'R',    'R',    '-',  '-'),
  ('stock_usage',      'R',    'R',    '-',  '-'),
  ('subscriptions',    'R',    '-',    '-',  '-'),
  ('tenants',          'RU',   'R',    'R',  'R'),
  ('trucks',           'RIU',  'R',    'R',  'R')
$$;

create or replace function tests.is_ext(o oid) returns boolean language sql stable as $$ select exists (select 1 from pg_depend d where d.objid = o and d.deptype = 'e') $$;

select tests.ok(not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm', 'f', 'p')), 'مفيش view بيعدّي من فوق RLS (لو اتعمل: ضيف اختباره هنا)');
do $$ declare v text; begin
  select string_agg(coalesce(c.relname, x.tbl), ', ') into v from (select relname::text from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') c
    full join tests.expected_tables() x on x.tbl = c.relname where c.relname is null or x.tbl is null;
  if v is not null then raise exception 'FAIL: جداول من غير تغطية عزل في 98_access_matrix.sql: %', v; end if;
end $$;
select tests.ok(not exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), 'RLS شغال على كل الجداول');
select tests.ok(not exists (select 1 from pg_class c, unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('anon', c.oid, p) and (c.relname, p) <> ('reserved_slugs', 'select')), 'الزائر مالوش صلاحية على أي جدول');

-- أي عمود رقمي (فلوس) يتعدّل أو يتضاف مباشرة: القائمة دي بس. عمود جديد بره القائمة = فشل
do $$ declare v text; begin
  select string_agg(c.relname || '.' || a.attname, ', ') into v from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.atttypid = 'numeric'::regtype
    and (has_column_privilege('authenticated', c.oid, a.attnum, 'update') or has_column_privilege('authenticated', c.oid, a.attnum, 'insert'))
    and c.relname || '.' || a.attname not in ('products.price', 'products.cost', 'expenses.amount');
  if v is not null then raise exception 'FAIL: عمود فلوس مفتوح للتعديل المباشر: %', v; end if;
end $$;

-- الصلاحية الفعلية لدور على جدول. بيجرب الأوامر نفسها، ومن غير triggers عشان نختبر RLS والـ grants لوحدهم. كل حاجة بترجع.
create or replace function tests.probe(p_role text, p_tbl text) returns text language plpgsql as $$
declare
  v_t uuid := (select t from m); v_rel regclass := format('public.%I', p_tbl); v_uid uuid := (select uid from who where role = p_role);
  v_key text; v_mine bigint; v_seen bigint; v_foreign bigint; v_n bigint; v_out text := ''; v_row jsonb; v_other jsonb; v_cols text; v_col text; v_x jsonb; v_kind text;
begin
  v_key := case when p_tbl = 'tenants' then 'id' when exists (select 1 from pg_attribute where attrelid = v_rel and attname = 'tenant_id' and not attisdropped) then 'tenant_id' end;
  if v_key is null then v_key := '(select t from m)'; end if; -- جدول عام: كل صفوفه تتحسب واحدة
  execute format('select count(*) from %s where %s = $1', v_rel, v_key) into v_mine using v_t;
  if v_mine = 0 then raise exception 'FAIL: الجدول % فاضي في tests.fill_matrix()، فالعزل عليه مش متجرب', p_tbl; end if;
  execute format('select to_jsonb(x) from %s x where %s = $1 %s limit 1', v_rel, v_key, case when p_tbl = 'memberships' then 'and role = ''kitchen''' else '' end) into v_row using v_t;
  execute format('select to_jsonb(x) from %s x where %s <> $1 limit 1', v_rel, v_key) into v_other using v_t;
  if p_role in ('stranger') then v_t := (select t2 from m); end if;
  select string_agg(quote_ident(a.attname), ', ') into v_cols from pg_attribute a where a.attrelid = v_rel and a.attnum > 0 and not a.attisdropped and a.attidentity = '' and a.attgenerated = '' and has_column_privilege('authenticated', v_rel, a.attnum, 'insert');
  select quote_ident(a.attname) into v_col from pg_attribute a where a.attrelid = v_rel and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', v_rel, a.attnum, 'update') order by a.attname = 'tenant_id', a.attnum limit 1;

  perform tests.be(p_role);
  begin -- قراية
    set local role authenticated;
    execute format('select count(*) filter (where %1$s = $1), count(*) filter (where %1$s <> $1) from %2$s', v_key, v_rel) into v_seen, v_foreign using (select t from m);
    raise exception using errcode = 'TT001', message = v_seen || ' ' || v_foreign;
  exception when insufficient_privilege then v_seen := 0; v_foreign := 0;
    when sqlstate 'TT001' then v_seen := split_part(sqlerrm, ' ', 1); v_foreign := split_part(sqlerrm, ' ', 2);
  end;
  if p_role = 'stranger' then
    if v_seen > 0 and p_tbl <> 'reserved_slugs' then raise exception 'FAIL: الغريب بيقرا % صف من %', v_seen, p_tbl; end if;
  elsif v_foreign > 0 then raise exception 'FAIL: % بيقرا % صف من % لعميل تاني', p_role, v_foreign, p_tbl;
  end if;
  v_out := case when v_seen = 0 then '' when v_seen = v_mine then 'R' else 'r' end;

  -- إضافة: عندي، وعند غيري (الغريب: عند العميل ده)
  foreach v_kind in array array['mine', 'foreign'] loop
    v_x := case when (v_kind = 'mine') = (p_role <> 'stranger') then v_row else v_other end;
    continue when v_x is null or v_cols is null;
    if v_x ? 'created_by' then v_x := v_x || jsonb_build_object('created_by', v_uid); end if;
    begin
      set local role authenticated;
      execute format('insert into %s (%s) select %s from jsonb_populate_record(null::%s, $1)', v_rel, v_cols, v_cols, v_rel) using v_x;
      raise exception using errcode = 'TT001', message = 'in';
    exception when insufficient_privilege then null;
      when others then
        if (v_kind = 'foreign') then raise exception 'FAIL: % عدّى من RLS وهو بيضيف في % عند عميل تاني (%)', p_role, p_tbl, sqlerrm; end if;
        v_out := v_out || 'I';
    end;
  end loop;

  execute format('select count(*) from %s where %s = $1', v_rel, v_key) into v_mine using v_t;
  if v_col is not null then
    begin -- تعديل من غير where: لو لمس أكتر من صفوف عميله يبقى فيه تسريب
      set local role authenticated;
      execute format('update %s set %s = %s', v_rel, v_col, v_col);
      get diagnostics v_n = row_count;
      raise exception using errcode = 'TT001', message = v_n::text;
    exception when insufficient_privilege then v_n := 0; when sqlstate 'TT001' then v_n := sqlerrm::bigint;
    end;
    if v_n > v_mine or (p_role = 'ex' and v_n > 0) then raise exception 'FAIL: % عدّل % صف في % وعميله عنده % بس', p_role, v_n, p_tbl, v_mine; end if;
    if v_n > 0 then v_out := v_out || 'U'; end if;
    if v_n > 0 and v_key = 'tenant_id' and has_column_privilege('authenticated', v_rel, 'tenant_id', 'update') then
      begin -- ينقل صفوفه لعميل تاني
        set local role authenticated;
        execute format('update %s set tenant_id = $1', v_rel) using case when p_role = 'stranger' then (select t from m) else (select t2 from m) end;
        raise exception using errcode = 'TT001', message = 'moved';
      exception when insufficient_privilege then null;
        when others then raise exception 'FAIL: % نقل صف من % لعميل تاني (%)', p_role, p_tbl, sqlerrm;
      end;
    end if;
  end if;

  begin -- مسح من غير where
    set local role authenticated;
    execute format('delete from %s', v_rel);
    get diagnostics v_n = row_count;
    raise exception using errcode = 'TT001', message = v_n::text;
  exception when insufficient_privilege then v_n := 0; when sqlstate 'TT001' then v_n := sqlerrm::bigint;
  end;
  if v_n > v_mine or (p_role = 'ex' and v_n > 0) then raise exception 'FAIL: % مسح % صف من % وعميله عنده % بس', p_role, v_n, p_tbl, v_mine; end if;
  if v_n > 0 then v_out := v_out || 'D'; end if;
  return coalesce(nullif(v_out, ''), '-');
end $$;

do $$ declare x record; r text; v_got text; v_want text; v_bad text := ''; begin
  set local session_replication_role = replica; -- من غير triggers ولا FK
  for x in select * from tests.expected_tables() loop
    foreach r in array array['owner', 'admin', 'runner', 'kitchen', 'ex', 'stranger'] loop
      v_got := tests.probe(r, x.tbl);
      continue when r = 'stranger'; -- أي وصول ليه لصفوف العميل بيرمي خطأ جوه
      v_want := case r when 'owner' then x.owner when 'admin' then x.admin when 'runner' then x.runner when 'kitchen' then x.kitchen
        else case x.tbl when 'reserved_slugs' then 'R' else '-' end end;
      if v_got <> v_want then v_bad := v_bad || format(E'\n  %s × %s: المفروض %s والفعلي %s', r, x.tbl, v_want, v_got); end if;
    end loop;
  end loop;
  if v_bad <> '' then raise exception 'FAIL: صلاحيات الجداول اتغيرت:%', v_bad; end if;
  raise notice 'ok  كل دور × كل جدول (قراية وإضافة وتعديل ومسح ونقل لعميل تاني)';
end $$;

-- ---------- 3) الدوال ----------
-- 8 خانات: مالك، أدمن، مندوب، مطبخ، مندوب العربة التانية، أدمن موقوف، مالك تاني، مطوّر بكود المصادقة. Y مسموح، - ممنوع.
-- call فاضي = للسيرفر بس (service_role). الممنوع لازم يرجع 42501 أو نتيجة فاضية، والمسموح لازم ينجح.
create or replace function tests.expected_functions() returns table (sig text, allowed text, call text) language sql as $$ values
  ('place_order(uuid,jsonb)', 'YYY-----', $q$select public.place_order({t}, jsonb_build_object('id', gen_random_uuid(), 'truck_id', {k}, 'items', jsonb_build_array(jsonb_build_object('product_id', {product}))))$q$),
  ('advance_order(uuid,app.order_status)', 'YYYY----', $q$select public.advance_order(tests.mid(2), 'preparing')$q$),
  ('set_order_car(uuid,text,text)', 'YYY-----', $q$select public.set_order_car(tests.mid(2), 'كامري', 'أبيض')$q$),
  ('pay_order(uuid,jsonb)', 'YYY-----', $q$select public.pay_order(tests.mid(2), '[{"method": "cash"}]')$q$),
  ('cancel_order(uuid,text,boolean)', 'YYY-----', $q$select public.cancel_order(tests.mid(2), 'x', false)$q$),
  ('cancel_order(uuid,text,boolean)', 'YY------', $q$select public.cancel_order(tests.mid(3), 'x', true)$q$), -- مدفوع
  ('refund_order(uuid,text)', 'YY------', $q$select public.refund_order(tests.mid(5), 'x')$q$),
  ('change_payment_method(uuid,app.payment_method,uuid,text)', 'YY------', $q$select public.change_payment_method(tests.mid(3), 'card', null, 'x')$q$),
  ('issue_invoice(uuid)', 'YYY-----', $q$select public.issue_invoice(tests.mid(3))$q$),
  ('open_shift(uuid,uuid,numeric)', 'YYY-----', $q$select public.open_shift({t}, {k}, 0) from (select public.close_shift({shift}, 0)) x$q$),
  ('close_shift(uuid,numeric,text,numeric)', 'YYY-----', $q$select public.close_shift({shift}, 0)$q$),
  ('shift_summary(uuid)', 'YYY-----', $q$select public.shift_summary({shift})$q$),
  ('add_cash_movement(uuid,app.cash_movement_kind,numeric,app.expense_category,text)', 'YYY-----', $q$select public.add_cash_movement({shift}, 'expense', 1, 'gas', 'x')$q$),
  ('add_cash_movement(uuid,app.cash_movement_kind,numeric,app.expense_category,text)', 'YY------', $q$select public.add_cash_movement({shift}, 'handover', 1, null, 'x')$q$),
  ('void_cash_movement(uuid,text)', 'YY------', $q$select public.void_cash_movement({movement}, 'x')$q$),
  ('report_rejected(uuid,jsonb,text)', 'YYY-----', $q$select public.report_rejected({t}, jsonb_build_object('id', gen_random_uuid(), 'truck_id', {k}), 'x')$q$),
  ('close_rejected(uuid,text)', 'YY------', $q$select public.close_rejected({reject}, 'x')$q$),
  ('scan_alerts(uuid)', 'YY------', $q$select public.scan_alerts({t})$q$),
  ('see_alerts(uuid,uuid[])', 'Y-------', $q$select public.see_alerts({t}, null)$q$),
  ('set_alert_rules(uuid,jsonb)', 'YY------', $q$select public.set_alert_rules({t}, '{"cancel_min": 4}')$q$),
  ('profit_report(uuid,date,date,uuid)', 'YY------', $q$select public.profit_report({t}, current_date - 1, current_date)$q$),
  ('cash_flow_report(uuid,date,date,uuid)', 'YY------', $q$select public.cash_flow_report({t}, current_date - 1, current_date)$q$),
  ('staff_report(uuid,date,date,uuid)', 'YY------', $q$select public.staff_report({t}, current_date - 1, current_date)$q$),
  ('menu_report(uuid,date,date,uuid)', 'YY------', $q$select public.menu_report({t}, current_date - 1, current_date)$q$),
  ('heatmap_report(uuid,date,date,uuid)', 'YY------', $q$select public.heatmap_report({t}, current_date - 1, current_date)$q$),
  ('trucks_report(uuid,date,date)', 'YY------', $q$select public.trucks_report({t}, current_date - 1, current_date)$q$),
  ('customers_report(uuid,date,date,uuid)', 'YY------', $q$select public.customers_report({t}, current_date - 1, current_date)$q$),
  ('kitchen_report(uuid,date,date,uuid)', 'YY------', $q$select public.kitchen_report({t}, current_date - 1, current_date)$q$),
  ('vat_report(uuid,date,date)', 'YY------', $q$select public.vat_report({t}, current_date - 1, current_date)$q$),
  ('report_orders(uuid,date,date,uuid,jsonb,integer,integer)', 'YY------', $q$select public.report_orders({t}, current_date - 1, current_date)$q$),
  ('owner_brief(uuid,uuid)', 'YY------', $q$select public.owner_brief({t})$q$),
  ('daily_summary(uuid)', 'YY------', $q$select coalesce(public.daily_summary({t}), 'null')$q$),
  ('products_with_cost(uuid)', 'YY------', $q$select to_jsonb(x) from public.products_with_cost({t}) x limit 1$q$),
  ('customer_lookup(uuid,text)', 'YYY-Y---', $q$select public.customer_lookup({t}, 'أ أ أ 1')$q$),
  ('customers_snapshot(uuid,integer)', 'YYY-Y---', $q$select public.customers_snapshot({t})$q$),
  ('active_phones(uuid)', 'YYY-----', $q$select public.active_phones({t})$q$),
  ('update_customer(uuid,text,text,text)', 'YYY-Y---', $q$select public.update_customer({customer}, 'x', null, null)$q$),
  ('save_option_group(uuid,jsonb)', 'YY------', $q$select public.save_option_group({t}, '{"name": "x", "min_pick": 0, "max_pick": 1, "ask": true, "options": [{"name": "y", "price": 1, "cost": 0}]}')$q$),
  ('delete_option_group(uuid)', 'YY------', $q$select public.delete_option_group({group})$q$),
  ('confirm_sample_prices(uuid)', 'YY------', $q$select public.confirm_sample_prices({t})$q$),
  ('set_product_groups(uuid,uuid[])', 'YY------', $q$select public.set_product_groups({product}, '{}')$q$),
  ('options_with_cost(uuid)', 'YY------', $q$select to_jsonb(x) from public.options_with_cost({t}) x limit 1$q$),
  ('set_sold_out(uuid,boolean)', 'YYYYY---', $q$select public.set_sold_out({product}, true)$q$),
  ('discount_limit(uuid)', 'YYYYY---', $q$select public.discount_limit({t})$q$),
  ('discount_order(uuid,jsonb)', 'YYY-----', $q$select public.discount_order(tests.mid(2), '{"kind": "percent", "value": 1, "reason": "x"}')$q$),
  ('edit_order(uuid,jsonb,text)', 'YYY-----', $q$select public.edit_order(tests.mid(2), jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'product_id', {product}, 'qty', 1)), 'x')$q$),
  ('save_stock_item(uuid,jsonb)', 'YY------', $q$select public.save_stock_item({t}, jsonb_build_object('name', 'x', 'usage', jsonb_build_array(jsonb_build_object('product_id', {product}, 'qty', 1))))$q$),
  ('set_stock_active(uuid,boolean)', 'YY------', $q$select public.set_stock_active({stock}, false)$q$),
  ('buy_stock(uuid,uuid,uuid,integer,numeric,boolean,text)', 'YYY-----', $q$select public.buy_stock(gen_random_uuid(), {k}, {stock}, 1, 5, true, 'x')$q$),
  ('buy_stock(uuid,uuid,uuid,integer,numeric,boolean,text)', 'YY------', $q$select public.buy_stock(gen_random_uuid(), {k}, {stock}, 1, 5, false)$q$), -- من غير الدرج
  ('waste_stock(uuid,uuid,uuid,integer,text)', 'YYY-----', $q$select public.waste_stock(gen_random_uuid(), {k}, {stock}, 1, 'x')$q$),
  ('count_stock(uuid,uuid,jsonb)', 'YYY-----', $q$select public.count_stock(gen_random_uuid(), {k}, jsonb_build_array(jsonb_build_object('item_id', {stock}, 'units', 5)))$q$),
  ('stock_overview(uuid,uuid)', 'YY------', $q$select public.stock_overview({t}, {k})$q$),
  ('stock_report(uuid,date,date,uuid)', 'YY------', $q$select public.stock_report({t}, current_date - 1, current_date)$q$),
  ('einvoice_status(uuid)', 'Y-------', $q$select public.einvoice_status({t})$q$),
  ('activate_subscription(uuid,app.plan_code,integer,numeric,text,text,integer)', '-------Y', $q$select public.activate_subscription({t}, 'pro', 1, 199, 'cash')$q$),
  ('extend_trial(uuid,integer)', '-------Y', $q$select public.extend_trial({t}, 7)$q$),
  ('set_tenant_status(uuid,boolean)', '-------Y', $q$select public.set_tenant_status({t}, true)$q$),
  ('platform_stats(integer)', '-------Y', $q$select to_jsonb(x) from public.platform_stats(7) x limit 1$q$),
  ('platform_tenant(uuid)', '-------Y', $q$select to_jsonb(x) from public.platform_tenant({t}) x limit 1$q$),
  ('platform_tenants()', '-------Y', $q$select to_jsonb(x) from public.platform_tenants() x limit 1$q$),
  ('platform_errors(integer)', '-------Y', $q$select public.platform_errors()$q$),
  ('platform_einvoice_links(uuid)', '-------Y', $q$select public.platform_einvoice_links()$q$),
  ('platform_einvoice_state(uuid,boolean,text)', '-------Y', $q$select public.platform_einvoice_state({t}, true, 'x')$q$),
  ('find_customers(uuid,text)', 'Y-------', $q$select public.find_customers({t}, '')$q$),
  ('erase_customer(uuid)', 'Y-------', $q$select public.erase_customer({customer2})$q$),
  ('platform_einvoice()', '-------Y', $q$select public.platform_einvoice()$q$),
  -- بيرجّعوا حالة المستخدم نفسه، أو مالهمش علاقة بعميل
  ('platform_admin_status()', 'YYYYYYYY', $q$select public.platform_admin_status()$q$),
  ('slug_available(text)', 'YYYYYYYY', $q$select public.slug_available('matrix-free')$q$),
  -- الموظف وصاحب عميل: ممنوع يسجّل تاني (التغطية في 10 و20)
  ('create_tenant(text,text,app.business_type,text,text)', null, null),
  ('use_ready_menu(uuid,app.business_type)', null, null), -- محتاجة منيو فاضي: كل الأدوار في 99_first_use.sql
  ('approve_discount(uuid,uuid,text,numeric,numeric,uuid,uuid)', '', null), -- السيرفر بس، بعد رمز المدير
  ('einvoice_begin(uuid,uuid,jsonb)', '', null), ('einvoice_finish(uuid,uuid,uuid,text,text,timestamp with time zone)', '', null), ('einvoice_receipt(uuid)', '', null),
  ('einvoice_credentials(uuid)', '', null), ('einvoice_next(integer)', '', null), ('einvoice_reissue(uuid)', '', null),
  ('einvoice_result(uuid,uuid,text,integer,text,integer)', '', null), ('einvoice_save_keys(uuid,uuid,text,timestamp with time zone)', '', null), ('einvoice_save_link(uuid,jsonb)', '', null),
  ('einvoice_seal(uuid,uuid,jsonb)', '', null), ('einvoice_set_state(uuid,text,text)', '', null), ('pin_locked_until(uuid,uuid)', '', null),
  ('log_app_error(text,text,text,uuid,uuid,text)', '', null), ('hit_rate_limit(text,text,integer)', '', null),
  ('record_handover(uuid,numeric,text,uuid,uuid)', '', null), ('register_pin_result(uuid,uuid,boolean)', '', null)
$$;

create temp view pub as select p.oid, p.oid::regprocedure::text sig, p.prosecdef, p.proconfig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and not tests.is_ext(p.oid);
do $$ declare v text; begin
  select string_agg(coalesce(p.sig, x.sig), ', ') into v from pub p full join (select distinct sig from tests.expected_functions()) x on x.sig = p.sig where p.sig is null or x.sig is null;
  if v is not null then raise exception 'FAIL: دوال من غير تغطية صلاحيات في 98_access_matrix.sql: %', v; end if;
  select string_agg(p.sig, ', ') into v from pub p where has_function_privilege('anon', p.oid, 'execute') and p.sig <> 'slug_available(text)';
  if v is not null then raise exception 'FAIL: الزائر يقدر ينادي: %', v; end if;
  select string_agg(p.sig, ', ') into v from pub p join (select distinct sig, allowed from tests.expected_functions()) x on x.sig = p.sig where x.allowed = '' and has_function_privilege('authenticated', p.oid, 'execute');
  if v is not null then raise exception 'FAIL: دالة للسيرفر بس مفتوحة للمستخدمين: %', v; end if;
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace) and p.prosecdef and not tests.is_ext(p.oid)
    and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%');
  if v is not null then raise exception 'FAIL: security definer من غير search_path: %', v; end if;
  -- دوال app.* اللي بتكتب بصلاحيات النظام: ما تتناداش من بره (الـ triggers مستثناة، ما تتناداش أصلاً)
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p where p.pronamespace = 'app'::regnamespace and p.prosecdef and p.provolatile = 'v'
    and p.prorettype <> 'trigger'::regtype and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'));
  if v is not null then raise exception 'FAIL: دالة كتابة داخلية مفتوحة: %', v; end if;
  raise notice 'ok  كل الدوال متغطية، والزائر والسيرفر في حدودهم';
end $$;

create or replace function tests.try_call(p_role text, p_call text) returns text language plpgsql as $$
declare v_out text;
begin
  perform tests.be(p_role);
  begin
    set local role authenticated;
    execute p_call into v_out;
    raise exception using errcode = 'TT001', message = case when coalesce(v_out, '~') in ('~', '[]', '{}') then '-' else 'Y' end;
  exception when insufficient_privilege then return '-'; when sqlstate 'TT001' then return sqlerrm;
    when others then return 'خطأ: ' || sqlerrm;
  end;
end $$;
do $$ declare x record; r text; i int; v_call text; v_got text; v_want text; v_bad text := ''; v_void boolean; v record;
  roles text[] := array['owner', 'admin', 'runner', 'kitchen', 'runner2', 'ex', 'stranger', 'platform', 'platform1']; begin
  for x in select f.*, (select p.prorettype = 'void'::regtype from pg_proc p where p.oid = ('public.' || f.sig)::regprocedure) is_void from tests.expected_functions() f where f.call is not null loop
    v_call := replace(replace(x.call, '{t}', quote_literal((select t from m)) || '::uuid'), '{k}', quote_literal((select k from m)) || '::uuid');
    for v in select * from mv loop v_call := replace(v_call, '{' || v.name || '}', quote_literal(v.id) || '::uuid'); end loop;
    if x.is_void then v_call := 'select ''done'' from (' || v_call || ' offset 0) z where z is not null or true'; end if;
    for i in 1..9 loop
      r := roles[i];
      v_want := case when i = 9 then case when x.sig in ('platform_admin_status()', 'slug_available(text)') then 'Y' else '-' end else substr(x.allowed, i, 1) end;
      v_got := tests.try_call(r, v_call);
      if v_got <> v_want then v_bad := v_bad || format(E'\n  %s × %s: المفروض %s والفعلي %s', r, x.sig, v_want, v_got); end if;
    end loop;
  end loop;
  if v_bad <> '' then raise exception 'FAIL: صلاحيات الدوال اتغيرت:%', v_bad; end if;
  raise notice 'ok  كل دور × كل دالة';
end $$;

-- ---------- 4) TRUNCATE بيعدّي من فوق RLS، فمقفول على كل الجداول ----------
do $$ declare v text; begin
  select string_agg(distinct relname, ', ') into v from pg_class, unnest(array['anon', 'authenticated']) r, unnest(array['truncate', 'references', 'trigger']) p
  where relnamespace = 'public'::regnamespace and relkind = 'r' and has_table_privilege(r, oid, p);
  if v is not null then raise exception 'FAIL: صلاحية زيادة (truncate أو references أو trigger) على: %', v; end if;
  create table public.zz_next (id int); -- وجدول جديد بعدين
  if has_table_privilege('authenticated', 'public.zz_next', 'truncate') then raise exception 'FAIL: الجدول الجديد هياخد TRUNCATE'; end if;
  drop table public.zz_next;
  raise notice 'ok  مفيش TRUNCATE ولا REFERENCES ولا TRIGGER لأي مستخدم';
end $$;

select set_config('request.jwt.claims', '', false);
select tests.ok((select count(*) from tests.check_invariants((select t from m))) = 0, 'الثوابت سليمة');
\o
\echo ALL ACCESS MATRIX TESTS PASSED
