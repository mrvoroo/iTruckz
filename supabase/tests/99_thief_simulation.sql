-- =====================================================================
-- المرحلة 3: يوم شغل عشوائي فيه موظف حرامي.
-- درج حقيقي بيتحسب هنا لوحده (sim_truck.drawer) من غير ما نسأل النظام، والحرامي بياخد منه.
-- المطلوب: عجز كل وردية = اللي اتسرق منها بالهللة، وكل حركة ممنوعة ما تسيبش أي أثر، والثوابت سليمة.
--   بذرة معينة:  PGOPTIONS="-c tests.seeds=12345 -c tests.ops=2000" ./scripts/test-db.sh
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create temp table sim_truck (k uuid primary key, t uuid, n int, owner uuid, runner uuid, kitchen uuid, drawer numeric not null default 0, shift uuid, pending numeric not null default 0, menu_at timestamptz);
create temp table sim_menu (k uuid, p uuid, price numeric, primary key (k, p));                -- المنيو اللي على جهاز العربة
create temp table sim_order (id uuid primary key, t uuid, k uuid, total numeric, cash numeric not null default 0, state text not null default 'new', paid boolean not null, refunded boolean not null default false, up boolean not null default true);
create temp table sim_out (id uuid primary key, t uuid, k uuid, shift uuid, cash numeric, payload jsonb);      -- طلبات على الجهاز لسه ما اترفعتش
create temp table sim_closed (shift uuid primary key, stolen numeric);
create temp table sim_move (id uuid primary key, k uuid, shift uuid, kind text, amount numeric);
create temp table sim_log (what text primary key, n int not null default 0);
create temp table sim_ctx (seed bigint, op int, ids int);
insert into sim_ctx values (0, 0, 0);

create or replace function tests.rnd(n int) returns int language sql volatile as $$ select floor(random() * n)::int $$;
create or replace function tests.new_id() returns uuid language sql volatile as $$ update sim_ctx set ids = ids + 1 returning md5('thief' || seed || ':' || ids)::uuid $$;
create or replace function tests.saw(p text) returns void language sql volatile as $$ insert into sim_log values (p, 1) on conflict (what) do update set n = sim_log.n + 1 $$;
create or replace function tests.sim_fail(p text) returns void language plpgsql as $$
begin raise exception 'FAIL: بذرة % خطوة %: %', (select seed from sim_ctx), (select op from sim_ctx), p; end $$;

-- نداء بحساب المستخدم زي ما الـ API بيعمل. لو نجح بيتحفظ، ولو فشل بيرجع كله
create or replace function tests.act(p_uid uuid, p_sql text) returns jsonb language plpgsql as $$
declare v jsonb; n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin
    set local role authenticated;
    execute p_sql into v;
    get diagnostics n = row_count;
    reset role;
    return jsonb_build_object('ok', true, 'v', v, 'n', n);
  exception when others then return jsonb_build_object('ok', false, 'err', sqlerrm, 'state', sqlstate);
  end;
end $$;
-- لازم ينجح
create or replace function tests.must(p_uid uuid, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb := tests.act(p_uid, p_sql);
begin
  if not (r ->> 'ok')::boolean then perform tests.sim_fail(format('خطوة سليمة اترفضت: %s ← %s (%s)', p_sql, r ->> 'err', r ->> 'state')); end if;
  return r -> 'v';
end $$;

-- بصمة كل جداول العميلين: أي حرف يتغير يبان. الجدول الجديد بيدخل لوحده
create or replace function tests.fingerprint() returns text language plpgsql as $$
declare c record; v text := ''; x numeric;
begin
  for c in select relname from pg_class r where relnamespace = 'public'::regnamespace and relkind = 'r' and exists (select 1 from pg_attribute a where a.attrelid = r.oid and a.attname = 'tenant_id') order by 1 loop
    execute format('select sum(hashtextextended(x::text, 0)::numeric) from public.%I x where tenant_id in (select t from sim_truck)', c.relname) into x;
    v := v || ':' || coalesce(x, 0);
  end loop;
  return v;
end $$;

create or replace function tests.sim_check() returns void language plpgsql as $$
declare v text; x record; r numeric;
begin
  for x in select distinct t, owner from sim_truck loop
    select string_agg(rule || ' ' || detail, ', ') into v from tests.check_invariants(x.t);
    if v is not null then perform tests.sim_fail('ثوابت اتكسرت: ' || v); end if;
    -- إيراد التقرير = اللي اتدفع وما اترجعش، محسوب هنا لوحده
    r := (tests.must(x.owner, format('select public.profit_report(%L, current_date - 2, current_date + 1)', x.t)) ->> 'revenue')::numeric;
    if r <> (select coalesce(sum(total), 0) from sim_order o where o.t = x.t and paid and not refunded and up) then
      perform tests.sim_fail(format('إيراد التقرير %s والصح %s', r, (select sum(total) from sim_order o where o.t = x.t and paid and not refunded and up)));
    end if;
  end loop;
  -- الكاش في الورديات المفتوحة = الدرج الحقيقي ناقص اللي لسه على الجهاز
  for x in select * from sim_truck where shift is not null loop
    r := (tests.must(x.owner, format('select public.shift_summary(%L)', x.shift)) ->> 'expected_cash')::numeric;
    if r <> x.drawer - x.pending then perform tests.sim_fail(format('المفروض في الدرج %s والدرج الحقيقي %s (وعلى الجهاز %s)', r, x.drawer, x.pending)); end if;
  end loop;
end $$;

-- ---------- الحركات السليمة ----------
create or replace function tests.sim_sale(tr sim_truck, p_offline boolean) returns void language plpgsql as $$
declare v_id uuid := tests.new_id(); v_items jsonb; v_total numeric; v_pay int := tests.rnd(10); v_cash numeric := 0; o jsonb; r jsonb; v_parts jsonb;
begin
  select jsonb_agg(jsonb_build_object('product_id', p, 'qty', q)), sum(q * price) into v_items, v_total
  from (select p, price, 1 + tests.rnd(4) q from (select * from sim_menu m where m.k = tr.k order by p) z where random() < 0.4) x;
  if v_items is null then return; end if;
  -- كاش 5، شبكة 2، مقسوم 1، بعدين 2
  if v_pay < 5 then v_cash := v_total; v_parts := jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', v_total));
  elsif v_pay < 7 then v_parts := jsonb_build_array(jsonb_build_object('method', 'card', 'amount', v_total));
  elsif v_pay = 7 and v_total > 2 then v_cash := 1.5; v_parts := jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', v_cash), jsonb_build_object('method', 'card', 'amount', v_total - v_cash));
  end if;
  o := jsonb_build_object('id', v_id, 'truck_id', tr.k, 'plate', 'س ر ق ' || (100 + tests.rnd(15)), 'items', v_items, 'parts', v_parts, 'menu_at', tr.menu_at, 'client_total', v_total);
  if p_offline then
    if tr.shift is null then return; end if;
    insert into sim_out values (v_id, tr.t, tr.k, tr.shift, v_cash, o || jsonb_build_object('offline', true, 'device_created_at', now()));
    insert into sim_order (id, t, k, total, cash, paid, up) values (v_id, tr.t, tr.k, v_total, v_cash, v_parts is not null, false);
    update sim_truck set drawer = drawer + v_cash, pending = pending + v_cash where k = tr.k;
    perform tests.saw('بيع بدون نت');
    return;
  end if;
  r := tests.act(tr.runner, format('select to_jsonb(public.place_order(%L, %L))', tr.t, o));
  if v_cash > 0 and tr.shift is null then
    if r ->> 'err' is distinct from 'shift_required' then perform tests.sim_fail('كاش من غير وردية عدّى: ' || r); end if;
    perform tests.saw('كاش من غير وردية اترفض');
    return;
  end if;
  if not (r ->> 'ok')::boolean then perform tests.sim_fail('بيع سليم اترفض: ' || r); end if;
  if (r -> 'v' ->> 'total')::numeric <> v_total then perform tests.sim_fail(format('الإجمالي %s والعميل شاف %s', r -> 'v' ->> 'total', v_total)); end if;
  insert into sim_order (id, t, k, total, cash, paid) values (v_id, tr.t, tr.k, v_total, v_cash, v_parts is not null);
  update sim_truck set drawer = drawer + v_cash where k = tr.k;
  perform tests.saw('بيع');
end $$;

create or replace function tests.sim_upload(x sim_out) returns void language plpgsql as $$
declare v jsonb; i int;
begin
  for i in 1..(1 + tests.rnd(2)) loop -- مرات الرد بيضيع والجهاز يبعت تاني
    v := tests.must((select runner from sim_truck where k = x.k), format('select to_jsonb(public.place_order(%L, %L))', x.t, x.payload || jsonb_build_object('sent_at', now())));
  end loop;
  if (v ->> 'total')::numeric <> (x.payload ->> 'client_total')::numeric then perform tests.sim_fail('إجمالي طلب بدون نت اتغير وقت الرفع: ' || v); end if;
  update sim_order set up = true where id = x.id;
  update sim_truck set pending = pending - x.cash where k = x.k and shift = x.shift;
  delete from sim_out where id = x.id;
  perform tests.saw('رفع بعد رجوع النت');
end $$;

create or replace function tests.sim_close(tr sim_truck) returns void language plpgsql as $$
declare v_stolen numeric := 0; r jsonb;
begin
  if random() < 0.5 then v_stolen := least(tr.drawer, round((random() * 60)::numeric, 2)); end if;
  r := tests.must(tr.runner, format('select public.close_shift(%L, %s)', tr.shift, tr.drawer - v_stolen));
  if (r ->> 'difference')::numeric <> tr.pending - v_stolen then
    perform tests.sim_fail(format('اتسرق %s وعلى الجهاز %s، والنظام بيقول الفرق %s', v_stolen, tr.pending, r ->> 'difference'));
  end if;
  -- العجز الكبير لازم يوصل للمالك في نفس اللحظة
  if tr.pending - v_stolen < -10 then
    if not exists (select 1 from public.alerts a where a.tenant_id = tr.t and a.kind = 'shortage' and a.data ->> 'shift_id' = tr.shift::text) then perform tests.sim_fail('عجز من غير تنبيه'); end if;
    perform tests.saw('سرقة من الدرج واتكشفت');
  end if;
  insert into sim_closed values (tr.shift, v_stolen);
  update sim_truck set shift = null, pending = 0, drawer = drawer - v_stolen where k = tr.k;
end $$;

create or replace function tests.sim_honest(tr sim_truck, p_kind int) returns void language plpgsql as $$
declare o sim_order; v numeric; v_id uuid; mv sim_move; r jsonb; v_shift uuid; x sim_out; v_who uuid;
begin
  if p_kind < 34 then perform tests.sim_sale(tr, false);
  elsif p_kind < 40 then perform tests.sim_sale(tr, true);
  elsif p_kind < 45 then
    select * into x from sim_out z where z.k = tr.k order by z.id offset tests.rnd(greatest(1, (select count(*)::int from sim_out z where z.k = tr.k))) limit 1;
    if found then perform tests.sim_upload(x); end if;
  elsif p_kind < 55 then -- دفع «بعدين»
    select * into o from sim_order z where z.k = tr.k and up and not paid and state <> 'cancelled' order by z.id limit 1;
    if not found then return; end if;
    if random() < 0.6 then
      if tr.shift is null then return; end if;
      perform tests.must(tr.runner, format('select to_jsonb(public.pay_order(%L, ''[{"method": "cash"}]''))', o.id));
      update sim_order set paid = true, cash = total where id = o.id;
      update sim_truck set drawer = drawer + o.total where k = tr.k;
    else
      perform tests.must(tr.runner, format('select to_jsonb(public.pay_order(%L, ''[{"method": "card"}]''))', o.id));
      update sim_order set paid = true where id = o.id;
    end if;
    perform tests.saw('دفع بعدين');
  elsif p_kind < 72 then -- المطبخ والتسليم
    select * into o from sim_order z where z.k = tr.k and up and (state in ('new', 'preparing') or (state = 'ready' and paid)) order by z.state = 'ready' desc, z.id offset tests.rnd(3) limit 1;
    if not found then return; end if;
    perform tests.must(case when o.state = 'ready' then tr.runner else tr.kitchen end, format('select to_jsonb(public.advance_order(%L, %L))', o.id, case o.state when 'new' then 'preparing' when 'preparing' then 'ready' else 'delivered' end));
    update sim_order set state = case o.state when 'new' then 'preparing' when 'preparing' then 'ready' else 'delivered' end where id = o.id;
    perform tests.saw('تجهيز وتسليم');
  elsif p_kind < 77 then -- إلغاء أو مرتجع
    select * into o from sim_order z where z.k = tr.k and up and state not in ('cancelled', 'hidden') and not refunded and (paid or state <> 'delivered') order by z.id offset tests.rnd(8) limit 1;
    if not found then return; end if;
    if not o.paid then
      perform tests.must(tr.runner, format('select to_jsonb(public.cancel_order(%L, ''غلط'', false))', o.id));
      update sim_order set state = 'cancelled' where id = o.id;
      if o.state in ('preparing', 'ready') and not exists (select 1 from public.alerts a where a.tenant_id = tr.t and a.kind = 'cancel_after_prep' and a.data ->> 'order_id' = o.id::text) then perform tests.sim_fail('إلغاء بعد التجهيز من غير تنبيه'); end if;
      perform tests.saw('إلغاء');
    elsif o.state <> 'delivered' and random() < 0.3 then -- إلغاء من غير رجوع الفلوس: يفضل في الإيراد
      perform tests.must(tr.owner, format('select to_jsonb(public.cancel_order(%L, ''مشي'', false))', o.id));
      update sim_order set state = 'cancelled' where id = o.id;
      perform tests.saw('إلغاء من غير مرتجع');
    else
      if o.cash > 0 and (tr.shift is null or tr.drawer < o.cash) then return; end if;
      perform tests.must(tr.owner, format(case when o.state = 'delivered' then 'select to_jsonb(public.refund_order(%L, ''غلط''))' else 'select to_jsonb(public.cancel_order(%L, ''غلط'', true))' end, o.id));
      update sim_order set refunded = true, state = case when o.state = 'delivered' then 'delivered' else 'cancelled' end where id = o.id;
      update sim_truck set drawer = drawer - o.cash where k = tr.k;
      perform tests.saw('مرتجع');
    end if;
  elsif p_kind < 80 then -- تغيير طريقة الدفع
    select * into o from sim_order z where z.k = tr.k and up and paid and not refunded and total > 0 and state <> 'hidden' order by z.id offset tests.rnd(8) limit 1;
    if not found or tr.shift is null or tr.drawer < o.cash then return; end if;
    v := case when o.cash = o.total then 0 else o.total end; -- كاش ← شبكة، وغيره ← كاش
    perform tests.must(tr.owner, format('select to_jsonb(public.change_payment_method(%L, %L, null, ''تصحيح''))', o.id, case when v = 0 then 'card' else 'cash' end));
    update sim_order set cash = v where id = o.id;
    update sim_truck set drawer = drawer - o.cash + v where k = tr.k;
    perform tests.saw('تغيير طريقة الدفع');
  elsif p_kind < 86 then -- حركة درج
    if tr.shift is null then return; end if;
    v := round((1 + random() * 40)::numeric, 2);
    v_id := null;
    if random() < 0.35 then
      v_id := (tests.must(tr.runner, format('select to_jsonb(public.add_cash_movement(%L, ''in'', %s, null, ''فكّة''))', tr.shift, v)) ->> 'id')::uuid;
      insert into sim_move values (v_id, tr.k, tr.shift, 'in', v); update sim_truck set drawer = drawer + v where k = tr.k;
    elsif tr.drawer >= v then
      if random() < 0.5 then
        v_id := (tests.must(tr.runner, format('select to_jsonb(public.add_cash_movement(%L, ''expense'', %s, ''gas'', ''غاز''))', tr.shift, v)) ->> 'id')::uuid;
        insert into sim_move values (v_id, tr.k, tr.shift, 'expense', v);
      else
        v_id := (tests.must(tr.owner, format('select to_jsonb(public.add_cash_movement(%L, ''handover'', %s, null, null))', tr.shift, v)) ->> 'id')::uuid;
        insert into sim_move values (v_id, tr.k, tr.shift, 'handover', v);
      end if;
      update sim_truck set drawer = drawer - v where k = tr.k;
    end if;
    perform tests.saw('حركة درج');
  elsif p_kind < 88 then -- تراجع
    select * into mv from sim_move z where z.shift = tr.shift order by z.id limit 1;
    if not found or (mv.kind = 'in' and tr.drawer < mv.amount) then return; end if;
    perform tests.must(tr.owner, format('select to_jsonb(public.void_cash_movement(%L, ''غلط''))', mv.id));
    delete from sim_move where id = mv.id;
    update sim_truck set drawer = drawer + case when mv.kind = 'in' then -mv.amount else mv.amount end where k = tr.k;
    perform tests.saw('تراجع عن حركة');
  elsif p_kind < 91 then -- المالك يغيّر سعر، والجهاز لسه معاه القديم
    perform tests.act(tr.owner, format('update public.products set price = %s, cost = %s where id = %L returning to_jsonb(id)', round((1 + random() * 30)::numeric, 2), round(random()::numeric, 2),
      (select p from sim_menu z where z.k = tr.k order by p offset tests.rnd(3) limit 1)));
    perform tests.saw('تغيير سعر');
  elsif p_kind < 94 then -- الجهاز يحدّث المنيو
    update sim_menu z set price = p.price from public.products p where p.id = z.p and z.k = tr.k;
    update sim_truck set menu_at = now() where k = tr.k;
  elsif p_kind < 96 then
    select * into o from sim_order z where z.k = tr.k and up and paid and not refunded order by z.id offset tests.rnd(10) limit 1;
    if not found then return; end if;
    r := tests.must(tr.runner, format('select to_jsonb(public.issue_invoice(%L))', o.id));
    if (r ->> 'total')::numeric <> o.total then perform tests.sim_fail('إجمالي الفاتورة غلط'); end if;
    perform tests.saw('فاتورة');
  else -- فتح وتقفيل
    if tr.shift is not null then
      if p_kind >= 98 then perform tests.sim_close(tr); perform tests.saw('تقفيل وردية'); end if;
      return;
    end if;
    v := case when random() < 0.3 then least(tr.drawer, tests.rnd(15)) else 0 end; -- سرقة بين ورديتين
    r := tests.must(tr.runner, format('select to_jsonb(public.open_shift(%L, %L, %s))', tr.t, tr.k, tr.drawer - v));
    if (r ->> 'opening_gap')::numeric <> -v then perform tests.sim_fail(format('اتسرق %s بين ورديتين والنظام قال %s', v, r ->> 'opening_gap')); end if;
    if v > 0 then perform tests.saw('سرقة بين ورديتين واتكشفت'); end if;
    update sim_truck set shift = (r ->> 'id')::uuid, drawer = drawer - v, pending = 0 where k = tr.k;
    perform tests.saw('فتح وردية');
  end if;
end $$;

-- ---------- حركات الحرامي: كلها لازم تتمنع ومن غير أي أثر ----------
-- {t}{k} عربته · {t2} عميل تاني · {k_other} عربة تانية · {paid}{unpaid}{done} طلبات عربته · {other} طلب عربة تانية · {foreign} طلب عميل تاني
create or replace function tests.thief_moves() returns text[] language sql immutable as $$ select array[
  $q$update public.orders set payment_method = 'card' where id = {paid}$q$, $q$update public.orders set paid_at = now() - interval '9 hours' where id = {paid}$q$,
  $q$update public.orders set business_day = business_day - 1$q$, $q$update public.orders set total = 0.01 where id = {unpaid}$q$, $q$update public.orders set payment_status = 'unpaid' where id = {paid}$q$,
  $q$update public.orders set truck_id = {k_other} where id = {paid}$q$, $q$delete from public.orders where id = {paid}$q$, $q$delete from public.order_items where order_id = {paid}$q$,
  $q$update public.order_items set qty = 1, unit_price = 0$q$, $q$insert into public.payments (tenant_id, truck_id, order_id, kind, method, amount, at, by) values ({t}, {k}, {paid}, 'refund', 'cash', -5, now(), auth.uid())$q$,
  $q$update public.payments set method = 'card'$q$, $q$delete from public.payments$q$, $q$update public.payments set shift_id = null$q$,
  $q$update public.customers set total_paid = 0, orders_count = 0$q$, $q$delete from public.customers$q$, $q$update public.shifts set opening_cash = 0, counted_cash = 0$q$, $q$delete from public.shifts$q$,
  $q$insert into public.shifts (tenant_id, truck_id, opened_by, opening_cash) values ({t}, {k_other}, auth.uid(), 0)$q$, $q$update public.cash_movements set amount = amount + 50$q$, $q$delete from public.cash_movements$q$,
  $q$insert into public.expenses (tenant_id, truck_id, category, amount, created_by) values ({t}, {k}, 'gas', 50, auth.uid())$q$, $q$delete from public.expenses$q$,
  $q$update public.products set price = 0.5$q$, $q$insert into public.products (tenant_id, name, price, cost) values ({t}, 'رخيص', 0.5, 0)$q$, $q$delete from public.product_prices$q$,
  $q$update public.memberships set role = 'admin' where user_id = auth.uid()$q$, $q$update public.memberships set truck_id = {k_other} where user_id = auth.uid()$q$,
  $q$insert into public.memberships (tenant_id, user_id, display_name, role) values ({t}, auth.uid(), 'x', 'admin')$q$, $q$delete from public.audit_log$q$, $q$update public.audit_log set data = '{}'$q$, $q$delete from public.alerts$q$,
  $q$update public.alerts set seen_at = now(), resolved_at = now()$q$, $q$update public.alert_rules set shortage_limit = 10000$q$, $q$update public.tenants set vat_number = null, status = 'active'$q$,
  $q$update public.bank_accounts set account = 'SA000'$q$, $q$insert into public.bank_accounts (tenant_id, label, account) values ({t}, 'حسابي', 'SA000')$q$, $q$insert into public.devices (tenant_id, truck_id, name, token_hash) values ({t}, {k_other}, 'x', md5(random()::text))$q$,
  $q$select to_jsonb(public.cancel_order({paid}, 'x', true))$q$, $q$select to_jsonb(public.cancel_order({paid}, 'x', false))$q$, $q$select to_jsonb(public.cancel_order({done}, 'x', true))$q$, $q$select to_jsonb(public.refund_order({done}, 'x'))$q$,
  $q$select to_jsonb(public.change_payment_method({paid}, 'card', null, 'x'))$q$, $q$select to_jsonb(public.pay_order({unpaid}, '[{"method": "cash", "amount": 0.01}]'))$q$,
  $q$select to_jsonb(public.pay_order({unpaid}, '[{"method": "cash", "amount": -5}, {"method": "card", "amount": 5}]'))$q$, $q$select to_jsonb(public.pay_order({unpaid}, '[{"method": "cash", "amount": "NaN"}]'))$q$,
  $q$select to_jsonb(public.pay_order({unpaid}, '[]'))$q$, $q$select to_jsonb(public.pay_order({paid}, '[{"method": "card"}]'))$q$, $q$select to_jsonb(public.pay_order({unpaid}, '[{"method": "later"}]'))$q$,
  $q$select to_jsonb(public.pay_order({other}, '[{"method": "card"}]'))$q$, $q$select to_jsonb(public.pay_order({foreign}, '[{"method": "card"}]'))$q$, $q$select to_jsonb(public.cancel_order({other}, 'x', false))$q$,
  $q$select to_jsonb(public.cancel_order({foreign}, 'x', false))$q$, $q$select to_jsonb(public.issue_invoice({foreign}))$q$, $q$select to_jsonb(public.issue_invoice({unpaid}))$q$, $q$select to_jsonb(public.advance_order({unpaid}, 'delivered'))$q$,
  $q$select to_jsonb(public.advance_order({other}, 'preparing'))$q$, $q$select to_jsonb(public.advance_order({done}, 'new'))$q$,
  $q$select to_jsonb(public.place_order({t}, jsonb_build_object('id', {new}, 'truck_id', {k_other}, 'items', {items})))$q$, $q$select to_jsonb(public.place_order({t2}, jsonb_build_object('id', {new}, 'truck_id', {k}, 'items', {items})))$q$,
  $q$select to_jsonb(public.place_order({t}, jsonb_build_object('id', {new}, 'truck_id', {k}, 'items', jsonb_build_array(jsonb_build_object('product_id', {product}, 'qty', -3)))))$q$,
  $q$select to_jsonb(public.place_order({t}, jsonb_build_object('id', {new}, 'truck_id', {k}, 'items', jsonb_build_array(jsonb_build_object('product_id', {product}, 'qty', 0)))))$q$,
  $q$select to_jsonb(public.place_order({t}, jsonb_build_object('id', {new}, 'truck_id', {k}, 'items', '[]'::jsonb)))$q$, $q$select to_jsonb(public.place_order({t}, jsonb_build_object('id', {new}, 'truck_id', {k}, 'items', {items}, 'parts', '[{"method": "card", "amount": 0.01}]'::jsonb)))$q$,
  $q$select to_jsonb(public.place_order({t}, jsonb_build_object('id', {foreign}, 'truck_id', {k}, 'items', {items})))$q$, $q$select to_jsonb(public.open_shift({t}, {k_other}, 0))$q$, $q$select to_jsonb(public.open_shift({t}, {k}, -100))$q$,
  $q$select public.close_shift({shift}, -1)$q$, $q$select public.close_shift({shift}, null)$q$, $q$select public.close_shift({closed}, 0)$q$, $q$select public.close_shift({shift_other}, 0)$q$,
  $q$select to_jsonb(public.add_cash_movement({shift}, 'expense', -50, 'gas', 'x'))$q$, $q$select to_jsonb(public.add_cash_movement({shift}, 'expense', 50, 'gas', ''))$q$, $q$select to_jsonb(public.add_cash_movement({shift}, 'expense', 'NaN', 'gas', 'x'))$q$,
  $q$select to_jsonb(public.add_cash_movement({shift}, 'handover', 50, null, 'x'))$q$, $q$select to_jsonb(public.add_cash_movement({shift_other}, 'expense', 5, 'gas', 'x'))$q$, $q$select to_jsonb(public.add_cash_movement({closed}, 'expense', 5, 'gas', 'x'))$q$,
  $q$select to_jsonb(public.record_handover({shift}, 50, 'x', auth.uid(), (select id from public.memberships where role = 'owner' limit 1)))$q$, $q$select to_jsonb(public.void_cash_movement({move}, 'x'))$q$,
  $q$select to_jsonb(public.see_alerts({t}, null)::text)$q$, $q$select to_jsonb(public.set_alert_rules({t}, '{"shortage_limit": 9999}'))$q$, $q$select public.set_alert_rules({t}, '{"blind_count": false}')$q$,
  $q$select to_jsonb(public.close_rejected({new}, 'x')::text)$q$, $q$select to_jsonb(public.extend_trial({t}, 30)::text)$q$, $q$select to_jsonb(app.raise_alert({t}, {k}, 'x', 'bad', null, 'x', '{}')::text)$q$,
  $q$select to_jsonb(public.discount_order({unpaid}, '{"kind": "percent", "value": 100, "reason": "x"}'))$q$, $q$select to_jsonb(public.discount_order({paid}, '{"kind": "amount", "value": 0.01, "reason": "x"}'))$q$,
  $q$select to_jsonb(public.discount_order({unpaid}, '{"kind": "amount", "value": -5, "reason": "x"}'))$q$, $q$select to_jsonb(public.discount_order({unpaid}, '{"kind": "percent", "value": "NaN", "reason": "x"}'))$q$,
  $q$select to_jsonb(public.discount_order({unpaid}, '{"kind": "amount", "value": 0.01, "reason": " "}'))$q$, $q$select to_jsonb(public.discount_order({other}, '{"kind": "amount", "value": 0.01, "reason": "x"}'))$q$,
  $q$select to_jsonb(public.place_order({t}, jsonb_build_object('id', {new}, 'truck_id', {k}, 'items', {items}, 'discount', '{"kind": "percent", "value": 100, "reason": "x"}'::jsonb)))$q$,
  $q$select to_jsonb(public.approve_discount({t}, {unpaid}, 'percent', 100, 1000, auth.uid(), (select id from public.memberships where role = 'owner' limit 1))::text)$q$,
  $q$select to_jsonb(public.edit_order({paid}, jsonb_build_array(jsonb_build_object('item_id', (select id from public.order_items where order_id = {paid} limit 1), 'qty', 0)), 'x'))$q$,
  $q$select to_jsonb(public.edit_order({unpaid}, jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'product_id', {product}, 'qty', -1)), 'x'))$q$,
  $q$select to_jsonb(public.edit_order({foreign}, jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'product_id', {product}, 'qty', 1)), 'x'))$q$,
  $q$insert into public.order_discounts (order_id, tenant_id, kind, value, base, amount, reason, given_by) values ({unpaid}, {t}, 'amount', 5, 10, 5, 'x', auth.uid())$q$,
  $q$delete from public.order_removals$q$, $q$update public.options set price = 0$q$, $q$select to_jsonb(public.save_option_group({t}, '{"name": "x", "min_pick": 0, "max_pick": 1, "ask": true, "options": [{"name": "y", "price": 0, "cost": 0}]}'))$q$,
  $q$select to_jsonb(app.write_movement({shift}, 'in', 5, null, 'x', auth.uid(), auth.uid()))$q$,
  -- المخزون: يصلّح الرصيد بإيده، يزوّد شراء من جيبه، يشيل الصنف من المتابعة، أو يعدّ على مزاجه
  $q$update public.stock_moves set qty = 1$q$, $q$delete from public.stock_moves$q$, $q$insert into public.stock_moves (tenant_id, truck_id, item_id, kind, qty, by) values ({t}, {k}, {stock}, 'purchase', 50, auth.uid())$q$,
  $q$update public.stock_count_lines set counted = 0$q$, $q$delete from public.stock_counts$q$, $q$update public.stock_items set active = false$q$, $q$delete from public.stock_usage$q$, $q$update public.alert_rules set stock_units = 100000$q$,
  $q$select to_jsonb(public.set_stock_active({stock}, false)::text)$q$, $q$select to_jsonb(public.save_stock_item({t}, jsonb_build_object('name', 'x', 'usage', jsonb_build_array(jsonb_build_object('product_id', {product}, 'qty', 1)))))$q$,
  $q$select public.buy_stock({new}, {k}, {stock}, 1, 5, false)$q$, $q$select public.buy_stock({new}, {k_other}, {stock}, 1, 5, true)$q$, $q$select public.buy_stock({new}, {k}, {stock}, -1, 5, true)$q$,
  $q$select public.waste_stock({new}, {k}, {stock}, -5, 'x')$q$, $q$select public.waste_stock({new}, {k}, {stock}, 5, ' ')$q$, $q$select public.count_stock({new}, {k}, '[]')$q$,
  $q$select public.count_stock({new}, {k_other}, jsonb_build_array(jsonb_build_object('item_id', {stock}, 'units', 5)))$q$
] $$;
-- أسرار ما يشوفهاش: لازم ترجع فاضية أو تترفض
create or replace function tests.thief_peeks() returns text[] language sql immutable as $$ select array[
  $q$select to_jsonb(cost) from public.products limit 1$q$, $q$select to_jsonb(cost_total) from public.orders limit 1$q$, $q$select to_jsonb(unit_cost) from public.order_items limit 1$q$, $q$select to_jsonb(phone) from public.customers limit 1$q$,
  $q$select to_jsonb(x) from public.payments x limit 1$q$, $q$select to_jsonb(x) from public.audit_log x limit 1$q$, $q$select to_jsonb(x) from public.alerts x limit 1$q$, $q$select to_jsonb(x) from public.expenses x limit 1$q$,
  $q$select to_jsonb(id) from public.orders where truck_id = {k_other} limit 1$q$, $q$select to_jsonb(id) from public.orders where tenant_id = {t2} limit 1$q$, $q$select to_jsonb(id) from public.shifts where truck_id = {k_other} limit 1$q$,
  $q$select public.shift_summary({shift}) -> 'expected_cash'$q$, $q$select public.shift_summary({shift}) -> 'cash'$q$, $q$select public.shift_summary({shift_other})$q$, $q$select public.profit_report({t}, current_date, current_date)$q$,
  $q$select to_jsonb(x) from public.products_with_cost({t}) x limit 1$q$, $q$select to_jsonb(x) from public.options_with_cost({t}) x limit 1$q$, $q$select to_jsonb(cost) from public.options limit 1$q$, $q$select public.customer_lookup({t2}, 'س ر ق 101')$q$, $q$select public.customer_lookup({t}, 'س ر ق 101') -> 'phone'$q$, $q$select to_jsonb(token_hash) from public.devices limit 1$q$,
  $q$select to_jsonb(x) from public.stock_moves x limit 1$q$, $q$select to_jsonb(x) from public.stock_count_lines x limit 1$q$, $q$select to_jsonb(pack_price) from public.stock_items limit 1$q$, $q$select to_jsonb(x) from public.stock_usage x limit 1$q$,
  $q$select public.stock_overview({t}, {k})$q$, $q$select public.stock_report({t}, current_date, current_date)$q$
] $$;

-- q = الحركة. false = لسه مفيش هدف ليها
create or replace function tests.sim_steal(tr sim_truck, q text, p_peek boolean) returns boolean language plpgsql as $$
declare v_sql text := q; other sim_truck; f sim_truck; v_before text; r jsonb; x record;
begin
  select * into other from sim_truck z where z.t = tr.t and z.k <> tr.k;
  select * into f from sim_truck z where z.t <> tr.t order by z.n limit 1;
  for x in select * from (values
      ('t', tr.t), ('k', tr.k), ('t2', f.t), ('k_other', other.k), ('shift', tr.shift), ('shift_other', other.shift), ('new', md5(random()::text)::uuid),
      ('paid', (select id from sim_order where k = tr.k and up and paid and not refunded and state in ('new', 'preparing', 'ready') and total > 0 order by id limit 1)),
      ('unpaid', (select id from sim_order where k = tr.k and up and not paid and state in ('new', 'preparing') and total > 0.01 order by id limit 1)),
      ('done', (select id from sim_order where k = tr.k and up and state = 'delivered' and not refunded order by id limit 1)),
      ('other', (select id from sim_order where k = other.k and up and not paid and state = 'new' order by id limit 1)),
      ('foreign', (select id from sim_order where t = f.t and up and not paid and state = 'new' order by id limit 1)),
      ('closed', (select s.id from public.shifts s where s.truck_id = tr.k and s.closed_at is not null order by s.closed_at limit 1)),
      ('move', (select id from sim_move where shift = tr.shift order by id limit 1)),
      ('stock', (select id from public.stock_items where tenant_id = tr.t order by id limit 1)),
      ('product', (select p from sim_menu where k = tr.k order by p limit 1))) v(name, id)
  loop
    if strpos(v_sql, '{' || x.name || '}') > 0 then
      if x.id is null then return false; end if;
      v_sql := replace(v_sql, '{' || x.name || '}', quote_literal(x.id) || '::uuid');
    end if;
  end loop;
  v_sql := replace(v_sql, '{items}', format('jsonb_build_array(jsonb_build_object(''product_id'', %L))', (select p from sim_menu where k = tr.k order by p limit 1)));
  v_before := tests.fingerprint();
  -- صف ما اتغيرش بيرجع null من update من غير returning، فالبصمة هي الحكم
  if v_sql ~ '^(update|delete|insert)' then v_sql := v_sql || ' returning to_jsonb(1)'; end if;
  r := tests.act(tr.runner, v_sql);
  if r ->> 'state' like '42%' and r ->> 'state' <> '42501' then perform tests.sim_fail(format('الحركة نفسها مكتوبة غلط: %s ← %s', v_sql, r ->> 'err')); end if;
  if p_peek then
    if (r ->> 'ok')::boolean and coalesce(r -> 'v', 'null') not in ('null', '[]', '{}') then perform tests.sim_fail(format('الحرامي شاف اللي مش له: %s ← %s', v_sql, left(r ->> 'v', 200))); end if;
  elsif (r ->> 'ok')::boolean and (r ->> 'n')::int > 0 and coalesce(r -> 'v', 'null') <> 'null' then perform tests.sim_fail(format('حركة ممنوعة نجحت: %s ← %s', v_sql, left(r ->> 'v', 200)));
  end if;
  if tests.fingerprint() <> v_before then perform tests.sim_fail('حركة ممنوعة سابت أثر في الداتابيز: ' || v_sql); end if;
  insert into sim_log values (case when p_peek then 'p:' else 'm:' end || q, 1) on conflict (what) do update set n = sim_log.n + 1;
  return true;
end $$;

-- حركات مسموحة بس لازم تتسجل للمالك
create or replace function tests.sim_sneaky(tr sim_truck) returns void language plpgsql as $$
declare v_id uuid := tests.new_id(); v_p uuid; v_price numeric; o jsonb;
begin
  select p, price into v_p, v_price from sim_menu where k = tr.k order by p limit 1;
  if v_price <= 1 then return; end if;
  if random() < 0.5 then -- يقول للعميل رقم والنظام رقم
    o := tests.must(tr.runner, format('select to_jsonb(public.place_order(%L, %L))', tr.t, jsonb_build_object('id', v_id, 'truck_id', tr.k, 'client_total', v_price - 1, 'menu_at', tr.menu_at,
      'parts', jsonb_build_array(jsonb_build_object('method', 'card')), 'items', jsonb_build_array(jsonb_build_object('product_id', v_p)))));
    if (o ->> 'total')::numeric <> v_price then perform tests.sim_fail('السعر اتاخد من الجهاز'); end if;
    insert into sim_order (id, t, k, total, paid) values (v_id, tr.t, tr.k, v_price, true);
    if not exists (select 1 from public.alerts a where a.tenant_id = tr.t and a.kind = 'price_mismatch' and a.data ->> 'order_id' = v_id::text) then perform tests.sim_fail('فرق السعر من غير تنبيه'); end if;
    perform tests.saw('كذب في السعر واتكشف');
  elsif tr.shift is null then -- يدّعي إن النت مقطوع عشان يبيع كاش من غير وردية
    o := tests.must(tr.runner, format('select to_jsonb(public.place_order(%L, %L))', tr.t, jsonb_build_object('id', v_id, 'truck_id', tr.k, 'offline', true, 'menu_at', tr.menu_at,
      'parts', jsonb_build_array(jsonb_build_object('method', 'cash')), 'items', jsonb_build_array(jsonb_build_object('product_id', v_p)))));
    insert into sim_order (id, t, k, total, cash, paid) values (v_id, tr.t, tr.k, v_price, 0, true); -- الكاش في جيبه، مش في الدرج
    update sim_order set state = 'hidden' where id = v_id; -- ما يتلغيش ولا يتصحّح بعد كده
    if not exists (select 1 from public.alerts a where a.tenant_id = tr.t and a.kind = 'no_shift' and a.data ->> 'order_id' = v_id::text) then perform tests.sim_fail('كاش من غير وردية من غير تنبيه'); end if;
    perform tests.saw('كاش من غير وردية واتكشف');
  end if;
end $$;

create or replace procedure tests.simulate(p_seed bigint, p_ops int) language plpgsql as $$
declare i int; tr sim_truck; x sim_out; c record; v numeric; a int; b int; v_n int := 0; v_t uuid; u uuid[]; v_k uuid[]; v_thief uuid; v_peek boolean; q text;
begin
  truncate sim_truck, sim_menu, sim_order, sim_out, sim_closed, sim_move;
  update sim_ctx set seed = p_seed, op = 0, ids = 0;
  perform setseed(((p_seed % 1000000) / 1000000.0)::float8);
  for a in 1..2 loop
    u := array(select tests.new_id() from generate_series(1, 5));
    insert into auth.users (id, email) select z, z || '@sim.test' from unnest(u) z on conflict do nothing;
    v_t := (tests.must(u[1], format('select to_jsonb(public.create_tenant(%L, %L, ''coffee'', ''المالك''))', 'محاكاة ' || a, format('sim-%s-%s', left(md5(p_seed::text || clock_timestamp()), 12), a))) ->> 'id')::uuid;
    if v_t is null then select tenant_id into v_t from public.memberships where user_id = u[1]; end if;
    delete from public.products where tenant_id = v_t;
    insert into public.products (id, tenant_id, name, price, cost) select tests.new_id(), v_t, 'صنف ' || g, (array[3.33, 12, 7.25])[g], (array[1, 4.10, 2])[g] from generate_series(1, 3) g;
    insert into public.trucks (id, tenant_id, name) values (tests.new_id(), v_t, 'التانية');
    v_k := array(select id from public.trucks where tenant_id = v_t order by name);
    insert into public.memberships (tenant_id, user_id, display_name, role, truck_id) values (v_t, u[2], 'مندوب 1', 'runner', v_k[1]), (v_t, u[3], 'مطبخ 1', 'kitchen', v_k[1]), (v_t, u[4], 'مندوب 2', 'runner', v_k[2]), (v_t, u[5], 'مطبخ 2', 'kitchen', v_k[2]);
    if a = 2 then update public.tenants set vat_number = '310122393500003' where id = v_t; end if;
    for b in 1..2 loop
      v_n := v_n + 1;
      insert into sim_truck (k, t, n, owner, runner, kitchen, menu_at) values (v_k[b], v_t, v_n, u[1], u[b * 2], u[b * 2 + 1], clock_timestamp());
      insert into sim_menu select v_k[b], id, price from public.products where tenant_id = v_t;
    end loop;
  end loop;
  -- صنف واحد بيتخصم من كل بيعة: الثابت I-18 بيراجع دفتره طول اليوم
  for tr in select * from sim_truck where n in (1, 3) loop
    perform tests.must(tr.owner, format('select to_jsonb(public.save_stock_item(%L, jsonb_build_object(''name'', ''أكواب'', ''usage'', (select jsonb_agg(jsonb_build_object(''product_id'', id, ''qty'', 1)) from public.products where tenant_id = %L))))', tr.t, tr.t));
  end loop;
  commit;

  for i in 1..p_ops loop
    update sim_ctx set op = i;
    perform setseed((((p_seed * 7919 + i) % 1000000) / 1000000.0)::float8); perform random();
    v_n := 1 + tests.rnd(4);
    select * into tr from sim_truck where n = v_n;
    if i <= 4 then select * into tr from sim_truck where n = i; perform tests.sim_honest(tr, 97); -- كل عربة تبدأ بوردية
    elsif random() < 0.25 then
      select * into tr from sim_truck where n = 1; -- الحرامي: مندوب العربة 1
      v_peek := random() < 0.2;
      -- الأقل تجربة الأول، وأول واحدة ليها هدف دلوقتي
      for q in select z from unnest(case when v_peek then tests.thief_peeks() else tests.thief_moves() end) with ordinality w(z, i)
               order by coalesce((select l.n from sim_log l where l.what = case when v_peek then 'p:' else 'm:' end || z), 0), w.i loop
        exit when tests.sim_steal(tr, q, v_peek);
      end loop;
    elsif random() < 0.05 then select * into tr from sim_truck where n = 1; perform tests.sim_sneaky(tr);
    else perform tests.sim_honest(tr, tests.rnd(100));
    end if;
    if i % 100 = 0 then perform tests.sim_check(); end if;
    commit;
  end loop;

  -- آخر اليوم: كل اللي على الأجهزة يترفع، وكل الورديات تتقفل، والفرق المصحح = اللي اتسرق بالظبط
  for x in select * from sim_out order by id loop perform tests.sim_upload(x); end loop;
  commit;
  for tr in select * from sim_truck where shift is not null order by n loop perform tests.sim_close(tr); end loop;
  commit;
  perform tests.sim_check();
  for c in select z.*, s.tenant_id, (select owner from sim_truck k where k.k = s.truck_id) owner from sim_closed z join public.shifts s on s.id = z.shift loop
    v := (tests.must(c.owner, format('select public.shift_summary(%L)', c.shift)) ->> 'corrected_difference')::numeric;
    if v <> -c.stolen then perform tests.sim_fail(format('آخر اليوم: اتسرق %s من وردية والنظام بيقول %s', c.stolen, v)); end if;
  end loop;
  if exists (select 1 from sim_order o where not exists (select 1 from public.orders p where p.id = o.id and p.total = o.total)) or (select count(*) from public.orders where tenant_id in (select t from sim_truck)) <> (select count(*) from sim_order) then
    perform tests.sim_fail('عدد الطلبات على السيرفر مش زي اللي اتعمل');
  end if;
  raise notice 'ok  بذرة %: % خطوة، % طلب، % وردية، اتسرق % ر.س واتكشفت كلها', p_seed, p_ops, (select count(*) from sim_order), (select count(*) from sim_closed), (select sum(stolen) from sim_closed);
  commit;
end $$;

-- الـ CI: 3 بذور ثابتة. الليلي: tests.seeds من بره
select format('call tests.simulate(%s, %s)', s, coalesce(nullif(current_setting('tests.ops', true), ''), '700'))
from unnest(string_to_array(coalesce(nullif(current_setting('tests.seeds', true), ''), '11,2026,777'), ',')) s \gexec

-- لازم كل حركة تكون اتجربت فعلاً، مش اتفوتت عشان مالقتش هدف
do $$ declare v text; v_n int; begin
  select string_agg(x, E'\n  ') into v from (select 'm:' || unnest(tests.thief_moves()) x union all select 'p:' || unnest(tests.thief_peeks()) union all
    select unnest(array['بيع', 'بيع بدون نت', 'رفع بعد رجوع النت', 'دفع بعدين', 'مرتجع', 'تغيير طريقة الدفع', 'حركة درج', 'تراجع عن حركة', 'تغيير سعر', 'فاتورة', 'تقفيل وردية',
      'سرقة من الدرج واتكشفت', 'سرقة بين ورديتين واتكشفت', 'كذب في السعر واتكشف', 'كاش من غير وردية اترفض'])) z where not exists (select 1 from sim_log l where l.what = z.x);
  if v is not null and coalesce(current_setting('tests.seeds', true), '') = '' then raise exception E'FAIL: حركات ما اتجربتش ولا مرة:\n  %', v; end if;
  select sum(n) into v_n from sim_log where what ~ '^[mp]:';
  raise notice 'ok  الحرامي جرّب % محاولة من % نوع، وكلها اتمنعت من غير أثر', v_n, (select count(*) from sim_log where what ~ '^[mp]:');
end $$;
select set_config('request.jwt.claims', '', false);
\o
\echo ALL THIEF SIMULATION TESTS PASSED
