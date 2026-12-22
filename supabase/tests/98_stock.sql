-- =====================================================================
-- المرحلة 7: المخزون. بيع من غير تسجيل بيبان، والهدر المسجل ما يتحسبش نقص، ومفيش حاجة بتتخصم مرتين.
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

-- الدوال المساعدة (نفس اللي في 90 و96، عشان الملف يشتغل لوحده في mutations.sh)
create or replace function tests.throws_like(q text, code text, msg text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if position(code in sqlerrm) = 0 then raise exception 'FAIL: % (الخطأ طلع: %)', msg, sqlerrm; end if;
    raise notice 'ok  %', msg;
    return;
  end;
  raise exception 'FAIL: % (الأمر نجح)', msg;
end $$;
grant execute on function tests.throws_like(text, text, text) to authenticated, service_role;
create or replace function tests.as_user(n int) returns void language sql as $$ select tests.login(('00000000-0000-0000-0000-000000000' || n)::uuid) $$;

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000094' || g)::uuid, 'st' || g || '@test' from generate_series(0, 5) g;
select tests.as_user(940);
set role authenticated;
select public.create_tenant('كرك المخزون', 'stock-a', 'other', 'المالك');
reset role;
select tests.as_user(945);
set role authenticated;
select public.create_tenant('الجار', 'stock-b', 'other', 'الجار');
reset role;
drop table if exists g;
create temp table g as
select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() karak, gen_random_uuid() burger, null::uuid small, null::uuid big, null::uuid meat, null::uuid osize, null::uuid ocheese, null::uuid oextra,
  (select id from public.tenants where slug = 'stock-b') t2 from public.tenants t where slug = 'stock-a';
grant select, update on g to authenticated;
insert into public.products (id, tenant_id, name, price, cost) select karak, t, 'كرك', 5, 1 from g union all select burger, t, 'برجر', 20, 8 from g;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-000000000941'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from g union all
select t, '00000000-0000-0000-0000-000000000942'::uuid, 'سعد', 'runner', k from g union all
select t, '00000000-0000-0000-0000-000000000943'::uuid, 'مطبخ', 'kitchen', k from g union all
select t, '00000000-0000-0000-0000-000000000944'::uuid, 'فهد', 'runner', k from g;

create or replace function tests.kid(n int) returns uuid language sql immutable as $$ select ('94000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function tests.sell(n int, p uuid, q int, o uuid[] default '{}', x jsonb default '{}') returns uuid language sql as $$
  select (public.place_order(t, jsonb_build_object('id', tests.kid(n), 'truck_id', k, 'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', q, 'options', to_jsonb(o)))) || x)).id from g $$;
create or replace function tests.bal(p uuid) returns int language sql security definer as $$ select app.stock_balance(g.t, g.k, p) from g $$;
create or replace function tests.count3(n int, s int, b int, m int) returns jsonb language sql as $$
  select public.count_stock(tests.kid(n), k, jsonb_build_array(jsonb_build_object('item_id', small, 'units', s), jsonb_build_object('item_id', big, 'units', b), jsonb_build_object('item_id', meat, 'units', m))) from g $$;
create or replace function tests.short(p uuid) returns setof public.alerts language sql security definer as $$
  select a.* from public.alerts a, g where a.tenant_id = g.t and a.kind = 'stock_short' and a.data ->> 'item_id' = p::text and a.resolved_at is null order by a.at desc, a.key $$;
create or replace function tests.sline(n int) returns uuid language sql security definer as $$ select id from public.order_items where order_id = tests.kid(n) order by id limit 1 $$;
-- نرجّع كل اللي فات كام ساعة لورا (الدفتر مقفول، فبالـ replica)
create or replace function tests.back(h int) returns void language plpgsql security definer as $$ begin
  set local session_replication_role = replica;
  update public.stock_moves m set at = m.at - make_interval(hours => h) from g where m.tenant_id = g.t;
  update public.stock_counts m set at = m.at - make_interval(hours => h) from g where m.tenant_id = g.t;
  update public.stock_items m set counting_since = m.counting_since - make_interval(hours => h) from g where m.tenant_id = g.t;
  update public.shifts m set opened_at = m.opened_at - make_interval(hours => h), closed_at = m.closed_at - make_interval(hours => h) from g where m.tenant_id = g.t;
end $$;

-- ---------- 1) الميزة مقفولة: ولا أثر ----------
select tests.as_user(940);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.sell(1, karak, 2) from g;
select tests.ok((select count(*) from public.stock_moves) = 0 and (select public.stock_report(t, current_date - 1, current_date + 1) is null from g), 'من غير أصناف: البيع ما يكتبش حاجة والتقرير فاضي');

-- ---------- 2) الأصناف والربط ----------
update g set osize = null;
do $$ declare v uuid; begin
  v := public.save_option_group((select t from g), jsonb_build_object('name', 'الحجم', 'min_pick', 1, 'max_pick', 1, 'ask', true, 'products', (select jsonb_build_array(karak) from g),
    'options', '[{"name": "صغير", "price": 0, "cost": 0}, {"name": "كبير", "price": 3, "cost": 0}]'::jsonb));
  update g set osize = (select id from public.options where group_id = v and name = 'كبير'), ocheese = (select id from public.options where group_id = v and name = 'صغير');
  v := public.save_option_group((select t from g), jsonb_build_object('name', 'زيادة', 'min_pick', 0, 'max_pick', 1, 'ask', true, 'products', (select jsonb_build_array(burger) from g),
    'options', '[{"name": "لحم زيادة", "price": 6, "cost": 3}]'::jsonb));
  update g set oextra = (select id from public.options where group_id = v);
end $$;
update g set small = public.save_stock_item(t, jsonb_build_object('name', 'كوب صغير', 'pack_size', 50, 'pack_price', 10, 'low_at', 20, 'usage', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1))));
update g set big = public.save_stock_item(t, jsonb_build_object('name', 'كوب كبير', 'usage', jsonb_build_array(jsonb_build_object('option_id', osize, 'qty', 1, 'instead_of', small))));
update g set meat = public.save_stock_item(t, jsonb_build_object('name', 'لحم برجر', 'unit', 'قطعة', 'usage', jsonb_build_array(jsonb_build_object('product_id', burger, 'qty', 1), jsonb_build_object('option_id', oextra, 'qty', 1))));
select tests.throws_like(format('select public.save_stock_item(%L, ''{"name": "x", "usage": []}'')', t), 'stock_usage_invalid', 'صنف من غير منتجات ممنوع') from g;
select tests.throws_like(format('select public.save_stock_item(%L, ''{"name": "", "usage": [{"product_id": "%s", "qty": 1}]}'')', t, karak), 'stock_item_invalid', 'صنف من غير اسم ممنوع') from g;
select tests.throws_like(format('select public.save_stock_item(%L, ''{"name": "x", "usage": [{"product_id": "%s", "qty": 1}]}'')', t, gen_random_uuid()), 'stock_usage_invalid', 'منتج مش بتاع العربة ممنوع') from g;
do $$ begin
  for i in 1..7 loop perform public.save_stock_item(t, jsonb_build_object('name', 'حشو ' || i, 'usage', jsonb_build_array(jsonb_build_object('product_id', burger, 'qty', 1)))) from g; end loop;
  begin perform public.save_stock_item(t, jsonb_build_object('name', 'رقم 11', 'usage', jsonb_build_array(jsonb_build_object('product_id', burger, 'qty', 1)))) from g; raise exception 'FAIL: عدّى الحد';
  exception when others then if sqlerrm <> 'stock_limit' then raise; end if; end;
  perform public.set_stock_active(i.id, false) from public.stock_items i where i.name like 'حشو%';
end $$;
select tests.ok((select count(*) from public.stock_items where active) = 3, '10 أصناف بالكتير، والموقوف ما بيتحسبش');

-- ---------- 3) العدّ الأول بداية، والبيع بينزّل ----------
select tests.count3(100, 100, 100, 50);
select tests.ok((select count(*) from tests.short((select small from g))) = 0 and tests.bal(small) = 100, 'أول عدّ بداية ومش نقص') from g;
reset role;
select tests.as_user(942);
set role authenticated;
select tests.sell(2, karak, 3, array[ocheese]), tests.sell(3, karak, 2, array[osize]), tests.sell(4, burger, 2, array[oextra]) from g;
select tests.ok(tests.bal(small) = 97 and tests.bal(big) = 98 and tests.bal(meat) = 46, 'الصغير 3، والكبير ياخد كوب كبير بدل الصغير، واللحم الزيادة بيزوّد') from g;
select tests.sell(2, karak, 3, array[ocheese]) from g;
select tests.ok(tests.bal(small) = 97, 'نفس الطلب اترفع تاني: ما بيتخصمش مرتين') from g;
-- تعديل: 3 ← 1 قبل التجهيز، وبعدين صنف جديد
select public.edit_order(tests.kid(2), jsonb_build_array(jsonb_build_object('item_id', tests.sline(2), 'qty', 1)), null);
select public.edit_order(tests.kid(2), jsonb_build_array(jsonb_build_object('item_id', tests.sline(2), 'qty', 1)), null);
select tests.ok(tests.bal(small) = 99, 'التعديل قبل التجهيز بيرجّع، ومرة واحدة') from g;
select public.edit_order(tests.kid(2), jsonb_build_array(jsonb_build_object('id', tests.kid(900), 'product_id', karak, 'qty', 2, 'options', jsonb_build_array(osize))), null) from g;
select public.edit_order(tests.kid(2), jsonb_build_array(jsonb_build_object('id', tests.kid(900), 'product_id', karak, 'qty', 2, 'options', jsonb_build_array(osize))), null) from g;
select tests.ok(tests.bal(big) = 96, 'الصنف المضاف بينزل مرة واحدة') from g;
select public.cancel_order(tests.kid(2), 'العميل مشي', null);
select tests.ok(tests.bal(big) = 98 and tests.bal(small) = 100, 'الإلغاء قبل التجهيز بيرجّع كله') from g;
select public.advance_order(tests.kid(4), 'preparing');
select public.edit_order(tests.kid(4), jsonb_build_array(jsonb_build_object('item_id', tests.sline(4), 'qty', 1)), 'غلط');
select public.cancel_order(tests.kid(4), 'العميل مشي', null);
select tests.ok(tests.bal(meat) = 46, 'الإلغاء بعد التجهيز: البضاعة راحت') from g;
reset role;
select tests.ok((select sum(qty) from public.stock_moves where order_id = tests.kid(4) and kind = 'waste') = -4 and (select sum(qty) from public.stock_moves where order_id = tests.kid(4) and kind in ('sale', 'sale_undo')) = 0, 'وبقت هدر مش بيع');
-- تغيير الربط ما يغيّرش القديم
select tests.as_user(940);
set role authenticated;
select public.save_stock_item(t, jsonb_build_object('id', small, 'name', 'كوب صغير', 'pack_size', 50, 'pack_price', 10, 'low_at', 20, 'usage', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 2)))) from g;
select tests.sell(5, karak, 1, array[ocheese]) from g;
select public.save_stock_item(t, jsonb_build_object('id', small, 'name', 'كوب صغير', 'pack_size', 50, 'pack_price', 10, 'low_at', 20, 'usage', jsonb_build_array(jsonb_build_object('product_id', karak, 'qty', 1)))) from g;
select public.cancel_order(tests.kid(5), 'x', null);
select tests.ok(tests.bal(small) = 100, 'الإلغاء بيرجّع اللي اتخصم وقت البيع (2)، مش الربط الجديد (1)') from g;
reset role;

-- ---------- 4) السرقة: 5 أكواب اتباعوا من غير تسجيل ----------
select tests.as_user(942);
set role authenticated;
select tests.sell(10 + i, karak, 2, array[ocheese], '{"paid": true, "payment_method": "card"}') from g, generate_series(1, 5) i;
select public.close_shift(s.id, 0) from public.shifts s, g where s.tenant_id = g.t and s.closed_at is null;
reset role;
select tests.back(1);
-- وردية سعد: باع 10 بالنظام و5 من بره
select tests.as_user(942);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.count3(101, 90, 98, 46); -- مظبوط
select tests.sell(20 + i, karak, 2, array[ocheese], '{"paid": true, "payment_method": "card"}') from g, generate_series(1, 5) i;
select public.close_shift(s.id, 0) from public.shifts s, g where s.tenant_id = g.t and s.closed_at is null;
create temp table answer as select tests.count3(102, 75, 98, 46) a;
select tests.ok((select array_agg(k) from answer, jsonb_object_keys(a) k) = array['id'], 'رد العدّ ما فيهوش المتوقع ولا الفرق');
select tests.ok((select count(*) from public.stock_moves) = 0 and (select count(*) from public.stock_count_lines) = 0 and (select count(*) from public.stock_usage) = 0 and (select count(*) from public.alerts) = 0
  and (select count(*) from public.audit_log) = 0, 'المندوب ما يشوفش الدفتر ولا العدّ ولا الربط ولا التنبيه');
select tests.throws_like('select pack_price from public.stock_items', 'permission denied', 'المندوب ما يشوفش سعر الشراء');
select tests.throws_like('select low_at from public.stock_items', 'permission denied', 'ولا حد التنبيه');
select tests.throws_like(format('select public.stock_overview(%L, %L)', t, k), 'forbidden', 'ولا شاشة المالك') from g;
reset role;
select tests.ok((select a.actor = '00000000-0000-0000-0000-000000000942' and (a.data ->> 'short')::int = 5 and (a.data ->> 'value')::int = 25 and (a.data ->> 'used')::int = 20 and a.severity = 'bad'
  and a.data ->> 'shift_id' = (select s.id::text from public.shifts s, g where s.tenant_id = g.t order by s.closed_at desc limit 1) from tests.short((select small from g)) a),
  '5 مبيعات من غير تسجيل: ناقص 5 = حوالي 25 ريال باسم وردية سعد');
select tests.ok((select count(*) from tests.short((select big from g))) = 0, 'والمظبوط من غير تنبيه');
-- نفس العدّ تاني (دوستين)، وتصليح غلطة كتابة في نفس الوردية
select tests.as_user(942);
set role authenticated;
select tests.count3(102, 75, 98, 46), tests.count3(103, 750, 98, 46);
reset role;
select tests.ok((select count(*) from tests.short((select small from g))) = 0, 'رقم غلط كبير: الوردية زايدة');
select tests.as_user(942);
set role authenticated;
select tests.count3(104, 75, 98, 46);
reset role;
select tests.ok((select (a.data ->> 'short')::int from tests.short((select small from g)) a) = 5, 'التصليح في نفس الوردية: يرجع ناقص 5 بالظبط، مش 675');

-- ---------- 5) طلبات بدون نت اترفعت بعد العدّ ----------
select tests.as_user(942);
set role authenticated;
select tests.sell(30, karak, 5, array[ocheese], jsonb_build_object('offline', true, 'device_created_at', now() - interval '40 minutes', 'sent_at', now())) from g;
reset role;
select tests.ok(tests.bal(small) = 75, 'الرصيد بعد الرفع = اللي اتعدّ') from g;
select tests.back(1);
select tests.as_user(944);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.sell(40 + i, karak, 5, array[ocheese], '{"paid": true, "payment_method": "card"}') from g, generate_series(1, 4) i;
select public.close_shift(s.id, 0) from public.shifts s, g where s.tenant_id = g.t and s.closed_at is null;
select tests.count3(105, 48, 98, 46); -- المفروض 55
reset role;
select tests.ok((select (a.data ->> 'short')::int = 7 and a.actor = '00000000-0000-0000-0000-000000000944' from tests.short((select small from g)) a where (a.data ->> 'short')::int = 7), 'وردية فهد ناقصة 7، والنقص باسمه هو');
select tests.as_user(944);
set role authenticated;
select tests.sell(50, karak, 7, array[ocheese], jsonb_build_object('offline', true, 'device_created_at', clock_timestamp(), 'sent_at', clock_timestamp())) from g; -- بعد العدّ: بينزل عادي
select tests.ok(tests.bal(small) = 41, 'بيع بعد العدّ بينزل من الرصيد') from g;
select public.cancel_order(tests.kid(50), 'x', null);
reset role;
update public.stock_counts set at = at where false;
do $$ begin -- الطلبات دي اتباعت قبل العدّ بدقيقة واترفعت بعده
  perform tests.back(1); perform tests.as_user(944);
  perform tests.sell(51, karak, 7, array[ocheese], jsonb_build_object('offline', true, 'device_created_at', clock_timestamp() - interval '61 minutes', 'sent_at', clock_timestamp())) from g;
end $$;
select tests.ok(tests.bal(small) = 48 and not exists (select 1 from tests.short(small) a where a.actor = '00000000-0000-0000-0000-000000000944'), 'النقص طلع طلبات متأخرة: التنبيه اتحل لوحده') from g;

-- ---------- 6) الهدر المسجل مش نقص، بس بيبان ----------
select tests.as_user(944);
set role authenticated;
select public.open_shift(t, k, 200) from g;
select tests.throws_like(format('select public.waste_stock(%L, %L, %L, 2, '' '')', gen_random_uuid(), k, meat), 'reason_required', 'هدر من غير سبب ممنوع') from g;
select public.waste_stock(tests.kid(200), k, meat, 6, 'وقعت') from g;
select public.waste_stock(tests.kid(200), k, meat, 6, 'وقعت') from g;
select tests.ok(tests.bal(meat) = 40, 'الهدر بينزل مرة واحدة') from g;
select tests.count3(106, 48, 98, 40);
reset role;
select tests.ok((select count(*) from tests.short((select meat from g))) = 0, 'الهدر المسجل ما بيتحسبش نقص');
select tests.ok(exists (select 1 from public.alerts a, g where a.tenant_id = g.t and a.kind = 'stock_waste' and a.actor = '00000000-0000-0000-0000-000000000944' and (a.data ->> 'qty')::int = 6), 'هدر كتير من موظف واحد: تنبيه باسمه');

-- ---------- 7) الشراء ----------
select tests.as_user(944);
set role authenticated;
select tests.throws_like(format('select public.buy_stock(%L, %L, %L, 1, 10, false)', gen_random_uuid(), k, small), 'forbidden', 'المندوب يشتري من الدرج بس') from g;
select tests.throws_like(format('select public.buy_stock(%L, %L, %L, 1, 0, true)', gen_random_uuid(), k, small), 'invalid_amount', 'شراء بصفر ممنوع') from g;
select tests.throws_like(format('select public.buy_stock(%L, %L, %L, 0, 5, true)', gen_random_uuid(), k, small), 'stock_qty_invalid', 'شراء صفر كرتون ممنوع') from g;
select public.buy_stock(tests.kid(300), k, small, 2, 30, true, 'السوق') from g;
select public.buy_stock(tests.kid(300), k, small, 2, 30, true, 'السوق') from g;
select tests.ok(tests.bal(small) = 148, 'كرتونين × 50، ومرة واحدة') from g;
reset role;
select tests.ok((select count(*) = 1 and sum(amount) = 30 from public.cash_movements m, g where m.tenant_id = g.t and m.kind = 'expense') and (select count(*) = 1 and min(category::text) = 'supplies' from public.expenses e, g where e.tenant_id = g.t)
  and (select pack_price from public.stock_items i, g where i.id = g.small) = 10, 'مصروف واحد من الدرج، وسعر المندوب ما غيّرش سعر المالك');
select tests.as_user(941);
set role authenticated;
select tests.throws_like(format('delete from public.expenses where tenant_id = %L', t), 'expense_locked', 'مصروف الدرج ما يتمسحش من بره الوردية') from g;
select public.void_cash_movement(m.id, 'غلط') from public.cash_movements m, g where m.tenant_id = g.t and m.kind = 'expense' and m.reverses is null;
select tests.ok(tests.bal(small) = 48, 'التراجع عن المصروف بيرجّع الشراء') from g;
select public.buy_stock(tests.kid(301), k, small, 1, 12, false) from g;
select tests.throws_like(format('update public.expenses set amount = 1 where tenant_id = %L', t), 'stock_expense_locked', 'مبلغ الشراء ما يتعدّلش لوحده') from g;
select tests.ok((select (r ->> 'expenses')::numeric = 0 and (r ->> 'stock_bought')::numeric = 12 from g, public.profit_report(t, current_date - 1, current_date + 1) r), 'الشراء مش مصروف في الصافي (تكلفته في البيع)، وليه رقم لوحده');
reset role;
-- شراء وهمي + عدّ + مسح المصروف: المالك يعرف، والعدّ يتصلّح
select tests.as_user(944);
set role authenticated;
select tests.count3(107, 48, 98, 40); -- الـ 50 ما وصلوش
reset role;
select tests.ok((select (a.data ->> 'short')::int from tests.short((select small from g)) a where a.actor = '00000000-0000-0000-0000-000000000944') = 50, 'شراء متسجل وما وصلش: ناقص 50');
select tests.as_user(941);
set role authenticated;
delete from public.expenses where tenant_id = (select t from g);
reset role;
select tests.ok(tests.bal(small) = 48 and not exists (select 1 from tests.short(small) a where a.actor = '00000000-0000-0000-0000-000000000944')
  and exists (select 1 from public.alerts a where a.tenant_id = g.t and a.kind = 'stock_changed' and a.data ->> 'what' = 'purchase_undo' and a.severity = 'bad' and a.actor = '00000000-0000-0000-0000-000000000941'), 'مسح الشراء بيصلّح العدّ، والمالك بيعرف مين مسحه') from g;

-- ---------- 8) نقص صغير كل يوم ----------
select tests.as_user(944);
set role authenticated;
select public.close_shift(s.id, 200) from public.shifts s, g where s.tenant_id = g.t and s.closed_at is null;
reset role;
do $$ declare b int; n int; begin
  for n in 1..3 loop
    perform tests.back(24); perform tests.as_user(944);
    perform public.open_shift(t, k, 200) from g;
    perform tests.sell(400 + n, karak, 5, array[ocheese]) from g;
    perform public.close_shift(s.id, 200) from public.shifts s, g where s.tenant_id = g.t and s.closed_at is null;
    b := tests.bal((select small from g));
    perform tests.count3(400 + n, b - 2, 98, 40);
    if (select count(*) from tests.short((select small from g)) a where a.data ->> 'week' = 'true') <> least(n - 1, 1) then raise exception 'FAIL: كوبين كل يوم، يوم %', n; end if;
  end loop;
end $$;
select tests.ok((select (a.data ->> 'short')::int from tests.short((select small from g)) a where a.data ->> 'week' = 'true') = 4, 'كوبين كل يوم: كل يوم لوحده تحت الحد، والأسبوع بيكشفه');

-- ---------- 9) قرب يخلص ----------
select tests.ok(not exists (select 1 from public.alerts a, g where a.tenant_id = g.t and a.kind = 'stock_low' and a.resolved_at is null), 'فوق الحد: مفيش تنبيه');
select tests.as_user(940);
set role authenticated;
select tests.sell(500, karak, 20, array[ocheese]) from g;
select tests.sell(501, karak, 1, array[ocheese]) from g;
select tests.ok((select count(*) from public.alerts where kind = 'stock_low' and resolved_at is null) = 1, 'نزل تحت الحد: تنبيه واحد مهما اتباع');
select tests.sell(502, karak, 60, array[ocheese]) from g;
select tests.ok(tests.bal(small) < 0, 'الرصيد الناقص ما يوقفش البيع') from g;
select public.buy_stock(tests.kid(302), k, small, 4, 40, false) from g;
select tests.ok((select count(*) from public.alerts where kind = 'stock_low' and resolved_at is null) = 0, 'الشراء بيقفل التنبيه');
select tests.sell(503, karak, 99, array[ocheese]) from g;
select tests.sell(504, karak, 30, array[ocheese]) from g;
select tests.ok((select count(*) from public.alerts where kind = 'stock_low' and resolved_at is null) = 1, 'ولو قرب يخلص تاني: تنبيه جديد');
reset role;

-- ---------- 10) العدّ ناقص أو غلط، والوردية من غير عدّ ----------
select tests.as_user(942);
set role authenticated;
select tests.throws_like(format('select public.count_stock(%L, %L, ''[{"item_id": "%s", "units": 5}]'')', gen_random_uuid(), k, small), 'stock_count_incomplete', 'لازم كل الأصناف') from g;
select tests.throws_like(format('select tests.count3(600, -1, 5, 5)'), 'stock_qty_invalid', 'عدد بالسالب ممنوع');
select tests.throws_like(format('select public.count_stock(%L, %L, ''[{"item_id": "%s"}]'')', gen_random_uuid(), k, small), 'stock_qty_invalid', 'خانة فاضية مش صفر') from g;
select public.open_shift(t, k, 200) from g;
select public.close_shift(s.id, 200) from public.shifts s, g where s.tenant_id = g.t and s.closed_at is null; -- العدّ اتأجل، والكاش اتقفل
reset role;
select tests.back(2);
select tests.as_user(940);
set role authenticated;
select public.scan_alerts(t) from g;
select tests.ok((select count(*) from public.alerts where kind = 'stock_uncounted' and resolved_at is null) = 1, 'وردية من غير عدّ: تنبيه');
select tests.count3(601, 10, 98, 40);
select tests.ok((select count(*) from public.alerts where kind = 'stock_uncounted' and resolved_at is null) = 0, 'واتعدّت متأخر: اتحل');
select public.set_alert_rules(t, '{"stock_required": false, "stock_units": 1000}') from g;
select public.open_shift(t, k, 200) from g;
select public.close_shift(s.id, 200) from public.shifts s, g where s.tenant_id = g.t and s.closed_at is null;
reset role;
select tests.back(2);
select tests.as_user(940);
set role authenticated;
select public.scan_alerts(t) from g;
select tests.ok((select count(*) from public.alerts where kind = 'stock_uncounted' and resolved_at is null) = 0, 'المالك خلاه اختياري: مفيش تنبيه');
reset role;

-- ---------- 11) الأدمن اللي بيخبّي، والتلاعب المباشر، والجار ----------
select tests.as_user(941);
set role authenticated;
select public.save_stock_item(t, jsonb_build_object('id', big, 'name', 'كوب كبير', 'usage', jsonb_build_array(jsonb_build_object('option_id', osize, 'qty', 1)))) from g;
select public.set_stock_active(meat, false) from g;
select tests.ok((select count(*) from public.alerts where kind = 'stock_changed' and data ->> 'what' in ('usage', 'pause')) = 2, 'أدمن غيّر الربط أو وقّف صنف: المالك يعرف');
select tests.throws_like('update public.stock_moves set qty = -1', 'permission denied', 'الدفتر ما يتعدّلش');
select tests.throws_like('delete from public.stock_moves', 'permission denied', 'ولا يتمسح');
select tests.throws_like(format('insert into public.stock_moves (tenant_id, truck_id, item_id, kind, qty, at) values (%L, %L, %L, ''count_fix'', 5, now())', t, k, small), 'permission denied', 'ولا يتزوّد فيه') from g;
select tests.throws_like('update public.stock_items set pack_price = 1', 'permission denied', 'ولا الأصناف بنداء مباشر');
reset role;
select tests.throws_like('update public.stock_moves set qty = -1 where kind = ''sale''', 'stock_moves_immutable', 'ولا حتى من جوه السيرفر');
select tests.as_user(945);
set role authenticated;
select tests.ok((select count(*) from public.stock_items) + (select count(*) from public.stock_moves) + (select count(*) from public.stock_counts) = 0, 'الجار ما يشوفش حاجة');
select tests.throws_like(format('select public.waste_stock(%L, %L, %L, 1, ''x'')', gen_random_uuid(), k, small), 'forbidden', 'ولا يسجّل على عربة غيره') from g;
select tests.throws_like(format('select public.waste_stock(%L, %L, %L, 1, ''x'')', gen_random_uuid(), (select id from public.trucks limit 1), small), 'forbidden', 'ولا على عربته بصنف غيره') from g;
select tests.throws_like(format('select public.save_stock_item(%L, jsonb_build_object(''name'', ''x'', ''usage'', jsonb_build_array(jsonb_build_object(''product_id'', %L, ''qty'', 1))))', t2, karak), 'stock_usage_invalid', 'ولا يربط صنفه بمنتج غيره') from g;
select tests.throws_like(format('select public.save_stock_item(%L, jsonb_build_object(''id'', %L, ''name'', ''x'', ''usage'', ''[]''::jsonb))', t2, small), 'stock_item_unknown', 'ولا يعدّل صنف غيره') from g;
reset role;

-- ---------- 12) التقرير ----------
select tests.as_user(940);
set role authenticated;
select public.set_alert_rules(t, '{"stock_units": 3}') from g;
select tests.ok((select (x ->> 'waste')::int = 6 and (x ->> 'waste_flag')::boolean from g, jsonb_array_elements(public.stock_report(t, current_date - 20, current_date + 1) -> 'staff') x where x ->> 'uid' = '00000000-0000-0000-0000-000000000944'),
  'التقرير: هدر فهد بعلامة. وهدر الطلبات مش عليه تاني');
select tests.ok((select (x ->> 'short')::int = 6 from g, jsonb_array_elements(public.stock_report(t, current_date - 20, current_date + 1) -> 'staff') x where x ->> 'uid' = '00000000-0000-0000-0000-000000000944'), 'والكوبين كل يوم اتجمعوا باسمه: 6');
select tests.ok((select (r ->> 'net')::numeric = (r ->> 'revenue')::numeric - (r ->> 'vat')::numeric - (r ->> 'cost')::numeric - (r ->> 'waste')::numeric from g, public.profit_report(t, current_date - 20, current_date + 1) r), 'لا النقص ولا الهدر ولا الشراء بيغيّروا الصافي');
reset role;
-- ---------- 13) الشراء برّا الصافي: «كم لازم تبيع» ما يتغيرش، واللي من غير تكلفة بيتقال عليه ----------
select tests.as_user(945);
set role authenticated;
insert into public.products (tenant_id, name, price, cost) select t2, 'عصير', 10, 4 from g;
insert into public.products (tenant_id, name, price, cost) select t2, 'موية', 2, 0 from g;
select public.place_order(t2, jsonb_build_object('id', tests.kid(900 + i), 'truck_id', (select id from public.trucks limit 1), 'items', jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'عصير'), 'qty', 10)), 'parts', '[{"method": "card"}]'::jsonb))
from g, generate_series(1, 8) i;
insert into public.expenses (tenant_id, category, amount, spent_on, created_by) select t2, 'location', 240, current_date - 3, auth.uid() from g;
select public.save_stock_item(t2, jsonb_build_object('name', 'علب', 'usage', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1)) from public.products where name = 'عصير'))) from g;
reset role;
do $$ begin -- يوم لكل طلب، من امبارح لورا
  set local session_replication_role = replica;
  update public.orders o set created_at = o.created_at - make_interval(days => i), paid_at = o.paid_at - make_interval(days => i), business_day = o.business_day - i from generate_series(1, 8) i where o.id = tests.kid(900 + i);
  update public.payments y set at = y.at - make_interval(days => i) from generate_series(1, 8) i where y.order_id = tests.kid(900 + i);
end $$;
set role authenticated;
create temp table be as select public.heatmap_report(t2, current_date - 5, current_date) -> 'break_even' b from g;
select tests.ok((select b ->> 'status' = 'ok' and (b ->> 'sales_needed')::numeric > 0 from be), 'فيه رقم محسوب: ' || (select b::text from be));
select tests.ok((select jsonb_array_length(public.stock_overview(t2, (select id from public.trucks limit 1)) -> 'no_cost') = 0 and jsonb_array_length(public.profit_report(t2, current_date, current_date) -> 'stock_no_cost') = 0 from g), 'كل اللي بينقص ليه تكلفة: من غير تنبيه');
select public.buy_stock(tests.kid(950), (select id from public.trucks limit 1), (select id from public.stock_items), 100, 90, false);
reset role;
do $$ begin
  set local session_replication_role = replica;
  update public.expenses e set spent_on = current_date - 3 from public.stock_moves m where m.expense_id = e.id and m.id = tests.kid(950);
end $$;
set role authenticated;
select tests.ok((select public.heatmap_report(t2, current_date - 5, current_date) -> 'break_even' = (select b from be) from g), 'شراء البضاعة ما يغيّرش «كم لازم تبيع في اليوم»');
select public.save_stock_item(t2, jsonb_build_object('id', (select id from public.stock_items), 'name', 'علب', 'usage', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1)) from public.products))) from g;
select tests.ok((select public.profit_report(t2, current_date, current_date) -> 'stock_no_cost' = '["موية"]' and public.stock_overview(t2, (select id from public.trucks limit 1)) -> 'no_cost' = '["موية"]' from g), 'منتج بينقص بضاعة وتكلفته صفر: المالك يعرف اسمه');
update public.products set cost = 0.5 where name = 'موية';
select tests.ok((select public.profit_report(t2, current_date, current_date) -> 'stock_no_cost' = '[]' from g), 'سجّل التكلفة: التنبيه راح');
reset role;

-- ---------- 14) جرد بعد شراء: أول عدّ يتقارن بالمسجل ----------
-- اللي حصل في التجربة: اشترى 10 وتلف 1 وكتب 19، والنظام قال «كله مضبوط»
create or replace function tests.gap(p uuid) returns int language sql security definer as $$ select coalesce(sum(z.diff), 0)::int from g, app.stock_gaps(g.t2, g.k, now() - interval '1 day', 'infinity', p) z $$;
create or replace function tests.bal2(p uuid) returns int language sql security definer as $$ select app.stock_balance(g.t2, g.k, p) from g $$;
create or replace function tests.count_t2(n int, p_packs int, p_units int) returns jsonb language sql as $$
  select public.count_stock(tests.kid(n), k, jsonb_build_array(jsonb_build_object('item_id', small, 'packs', p_packs, 'units', p_units), jsonb_build_object('item_id', big, 'units', tests.bal2(big)), jsonb_build_object('item_id', meat, 'units', 50))) from g $$;
select tests.as_user(945);
set role authenticated;
update g set small = public.save_stock_item(t2, '{"name": "كاسات", "pack_size": 10}'::jsonb || jsonb_build_object('usage', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1)) from public.products where name = 'موية'))),
  big = (select id from public.stock_items where name = 'علب'), k = (select id from public.trucks limit 1), meat = public.save_stock_item(t2, jsonb_build_object('name', 'شفاطات', 'usage', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1)) from public.products where name = 'موية')));
select public.buy_stock(tests.kid(960), k, small, 1, 10, false), public.waste_stock(tests.kid(961), k, small, 1, 'انكسر') from g;
select tests.count_t2(962, 1, 9);
select tests.ok(tests.bal2(small) = 19 and tests.gap(small) = 10, 'اشترى 10 وتلف 1 وعدّ 19: زايد 10 يبان، مش «كله مضبوط»') from g;
select tests.ok(tests.gap(meat) = 0, 'صنف من غير شراء مسجل: أول عدّ بداية') from g;
select tests.count_t2(963, 0, 9);
select tests.ok(tests.bal2(small) = 9 and tests.gap(small) = 0, 'صلّح العدد لـ 9: مطابق ومفيش فرق') from g;
select tests.count_t2(964, 0, 6);
select tests.ok(tests.gap(small) = -3, 'عدّ 6 والمسجل 9: ناقص 3 من أول جرد') from g;
select tests.ok((select bool_and(z ->> 'staff' is null) from g, jsonb_array_elements(public.stock_overview(t2, k) -> 'gaps') z), 'ومن غير وردية: ما يتحسبش على موظف');
reset role;

select set_config('request.jwt.claims', '', false);
select tests.ok((select count(*) from tests.check_invariants((select t from g))) = 0, 'الثوابت سليمة: ' || coalesce((select string_agg(rule || ' ' || detail, '، ') from tests.check_invariants((select t from g))), ''));
\o
\echo ALL STOCK TESTS PASSED
