-- =====================================================================
-- المرحلة 1: دفتر الدفعات. كل نداء هنا مباشر للداتابيز بحساب كل دور.
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

-- لازم يفشل بالكود ده بالظبط (مش بأي خطأ تاني)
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
grant usage on schema tests to service_role;

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000090' || g)::uuid, 'l' || g || '@test' from generate_series(0, 5) g;
select tests.login('00000000-0000-0000-0000-000000000900');
set role authenticated;
select public.create_tenant('عربة الدفتر', 'ledger', 'coffee', 'المالك');
reset role;
create temp table l as
select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() k2, gen_random_uuid() p, gen_random_uuid() bank from public.tenants t where slug = 'ledger';
grant select on l to authenticated, service_role;
insert into public.trucks (id, tenant_id, name) select k2, t, 'العربة 2' from l;
insert into public.products (id, tenant_id, name, price, cost) select p, t, 'قهوة الدفتر', 10, 4 from l;
insert into public.bank_accounts (id, tenant_id, label, account) select bank, t, 'الأهلي', 'SA11' from l;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-000000000901'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from l union all
select t, '00000000-0000-0000-0000-000000000902'::uuid, 'مندوب', 'runner', k from l union all
select t, '00000000-0000-0000-0000-000000000903'::uuid, 'مطبخ', 'kitchen', k from l union all
select t, '00000000-0000-0000-0000-000000000904'::uuid, 'مندوب 2', 'runner', k2 from l;

-- طلب بكمية من «قهوة الدفتر» (10 ر.س). x = أي مفاتيح زيادة
create or replace function tests.sell(oid uuid, qty int, x jsonb default '{}') returns public.orders language sql as $$
  select public.place_order(t, jsonb_build_object('id', oid, 'truck_id', k, 'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', qty))) || x) from l
$$;
create or replace function tests.oid(n int) returns uuid language sql immutable as $$ select ('90000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function tests.pid(n int) returns uuid language sql immutable as $$ select ('91000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function tests.part(n int, m text, a numeric) returns jsonb language sql stable as $$
  select jsonb_build_object('id', tests.pid(n), 'method', m, 'amount', a, 'bank_account_id', case when m = 'transfer' then (select bank from l) end) $$;
create or replace function tests.paid_sum(o uuid) returns numeric language sql security definer as $$ select coalesce(sum(amount), 0) from public.payments where order_id = o $$;
-- من غير RLS: المندوب ما يشوفش الأرقام دي قبل العدّ (المرحلة 2)
create or replace function tests.shift_now() returns jsonb language sql security definer as $$
  select app.shift_numbers(s, now()) from public.shifts s where closed_at is null and truck_id = (select k from l) $$;
create or replace function tests.car_phone(c uuid) returns text language sql security definer as $$ select car_type || phone from public.customers where id = c $$;
create or replace function tests.shift_nums(p uuid) returns jsonb language sql security definer as $$ select app.shift_numbers(s, now()) from public.shifts s where id = p $$;
create or replace function tests.order_cost(p uuid) returns numeric language sql security definer as $$ select cost_total from public.orders where id = p $$;
create or replace function tests.pays(q text) returns bigint language plpgsql security definer as $$
declare n bigint; begin execute 'select count(*) from public.payments where ' || q into n; return n; end $$;
grant execute on all functions in schema tests to authenticated, service_role;

-- ---------- 2) الدفتر ما بيتعدّلش ----------
select tests.login('00000000-0000-0000-0000-000000000902'); -- مندوب
set role authenticated;
select public.open_shift(t, k, 100) from l;
select tests.sell(tests.oid(1), 3, '{"paid": true, "payment_method": "cash", "plate": "LDG 1"}');
select tests.ok(tests.paid_sum(tests.oid(1)) = 30 and tests.pays($$order_id = tests.oid(1) and kind = 'sale' and method = 'cash'$$) = 1,
  'البيع المدفوع = سطر واحد في الدفتر');
select tests.throws_like($$insert into public.payments (tenant_id, truck_id, order_id, kind, method, amount, at) select t, k, tests.oid(1), 'refund', 'cash', -5, now() from l$$, 'permission denied', 'المندوب ما يكتبش في الدفتر');
select tests.throws_like($$update public.payments set amount = 1$$, 'permission denied', 'المندوب ما يعدّلش الدفتر');
select tests.throws_like($$delete from public.payments$$, 'permission denied', 'المندوب ما يمسحش من الدفتر');
reset role;
select tests.login('00000000-0000-0000-0000-000000000900'); -- المالك
set role authenticated;
select tests.throws_like($$update public.payments set method = 'card'$$, 'permission denied', 'المالك نفسه ما يعدّلش الدفتر');
select tests.throws_like($$delete from public.payments$$, 'permission denied', 'المالك نفسه ما يمسحش من الدفتر');
reset role;
grant update, delete on public.payments to service_role; -- حتى لو حد رجّع الصلاحية: الـ trigger بيرفض
set role service_role;
select tests.throws_like($$update public.payments set amount = 1 where order_id = tests.oid(1)$$, 'payments_immutable', 'service_role ما يعدّلش الدفتر');
select tests.throws_like($$delete from public.payments where order_id = tests.oid(1)$$, 'payments_immutable', 'service_role ما يمسحش من الدفتر');
reset role;
revoke update, delete on public.payments from service_role;
select tests.throws_like($$truncate public.payments cascade$$, 'payments_immutable', 'تفريغ الدفتر مرفوض');
select tests.throws_like($$delete from public.orders where id = tests.oid(1)$$, 'payments_immutable', 'مسح طلب مدفوع مرفوض');

-- العزل: عربة تانية وعميل تاني
select tests.login('00000000-0000-0000-0000-000000000904');
set role authenticated;
select tests.ok(tests.cnt('select * from public.payments') = 0, 'مندوب العربة 2 ما يشوفش دفعات العربة 1');
select tests.throws_like($$select public.pay_order(tests.oid(1), '[]')$$, 'forbidden', 'مندوب عربة تانية ما يقبضش');
select tests.throws_like($$select public.advance_order(tests.oid(1), 'ready')$$, 'forbidden', 'مندوب عربة تانية ما يحرّكش الطلب');
select tests.throws_like($$select public.cancel_order(tests.oid(1), 'x', false)$$, 'forbidden', 'مندوب عربة تانية ما يلغيش');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000b'); -- مالك عميل تاني
set role authenticated;
select tests.ok(tests.cnt($$select * from public.payments where tenant_id = (select t from l)$$) = 0, 'مالك تاني ما يشوفش الدفتر');
select tests.ok(tests.cnt($$select * from public.product_prices where tenant_id = (select t from l)$$) = 0, 'مالك تاني ما يشوفش تاريخ الأسعار');
select tests.throws_like($$select public.change_payment_method(tests.oid(1), 'card', null, 'x')$$, 'forbidden', 'مالك تاني ما يغيّرش طريقة الدفع');
select tests.throws_like($$select public.cancel_order(tests.oid(1), 'x', true)$$, 'forbidden', 'مالك تاني ما يلغيش');
select tests.throws_like($$select public.update_customer((select id from public.customers limit 0), 'x', null, null)$$, 'forbidden', 'عميل مش موجود مرفوض');
reset role;
create temp table cust as select id from public.customers where plate = 'LDG1' and tenant_id = (select t from l);
grant select on cust to authenticated;
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.throws_like($$select public.update_customer((select id from cust), 'x', null, null)$$, 'forbidden', 'مالك تاني ما يعدّلش بيانات العميل');
reset role;

-- ---------- 3) قفل الجداول (كل تعديلات supabase/probes/staff_tampering.sql) ----------
select tests.login('00000000-0000-0000-0000-000000000902');
set role authenticated;
select tests.throws_like($$update public.orders set payment_method = 'card' where id = tests.oid(1)$$, 'permission denied', 'T-1: كاش لشبكة مرفوض');
select tests.throws_like($$update public.orders set paid_at = now() - interval '2 days' where id = tests.oid(1)$$, 'permission denied', 'T-2: تغيير وقت الدفع مرفوض');
select tests.throws_like($$update public.orders set business_day = '2020-01-01' where id = tests.oid(1)$$, 'permission denied', 'T-3: تغيير يوم الطلب مرفوض');
select tests.throws_like($$update public.orders set status = 'ready' where id = tests.oid(1)$$, 'permission denied', 'تغيير الحالة من الدالة بس');
select tests.throws_like($$update public.customers set total_paid = 9999, orders_count = 77$$, 'permission denied', 'T-4: سجل العميل مرفوض');
select tests.throws_like($$select public.change_payment_method(tests.oid(1), 'card', null, 'غلطة')$$, 'forbidden', 'المندوب ما يغيّرش طريقة دفع مدفوعة');
select tests.throws_like($$select public.cancel_order(tests.oid(1), 'x', true)$$, 'runner_cannot_cancel_paid', 'المندوب ما يلغيش المدفوع');
select tests.throws_like($$select app.write_sale((select o from public.orders o limit 1), '[]', now(), null)$$, 'permission denied', 'الدوال الداخلية مقفولة');
select public.update_customer((select id from cust), 'كامري', 'أبيض', '0555555555');
select tests.ok(tests.car_phone((select id from cust)) = 'كامري0555555555', 'المندوب يعدّل بيانات السيارة');
select tests.throws_like($$select public.update_customer((select id from cust), null, null, 'abc')$$, 'invalid_phone', 'جوال غلط مرفوض');
select tests.ok((select total_paid from public.customers where id = (select id from cust)) = 30, 'المدفوع ما اتأثرش');
reset role;
select tests.login('00000000-0000-0000-0000-000000000900');
set role authenticated;
select tests.throws_like($$update public.orders set payment_status = 'unpaid' where id = tests.oid(1)$$, 'permission denied', 'المالك نفسه ما يرجّعش الدفع بإيده');
reset role;
select tests.login('00000000-0000-0000-0000-000000000903'); -- مطبخ
set role authenticated;
select tests.throws_like($$select public.pay_order(tests.oid(1), '[]')$$, 'forbidden', 'المطبخ ما يقبضش');
select tests.throws_like($$select public.cancel_order(tests.oid(1), 'x', false)$$, 'kitchen_forbidden', 'المطبخ ما يلغيش');
select tests.throws_like($$select public.update_customer((select id from cust), 'x', null, null)$$, 'forbidden', 'المطبخ ما يعدّلش العملاء');
select tests.throws_like($$select public.change_payment_method(tests.oid(1), 'card', null, 'x')$$, 'forbidden', 'المطبخ ما يغيّرش طريقة الدفع');
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select tests.throws('select * from public.payments', 'الزائر ما يقراش الدفتر');
select tests.throws($$select public.pay_order(gen_random_uuid(), '[]')$$, 'الزائر ما ينادّيش دوال الدفع');
reset role;

-- الدفع: المجموع، والتكرار، والمقسوم
select tests.login('00000000-0000-0000-0000-000000000902');
set role authenticated;
select tests.sell(tests.oid(2), 3);
select tests.ok((select payment_status || '/' || payment_method from public.orders where id = tests.oid(2)) = 'unpaid/later', 'طلب ما اتدفعش');
select tests.throws_like($$select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'cash', 10), tests.part(2, 'card', 19)))$$, 'payment_mismatch', 'مجموع ناقص مرفوض');
select tests.throws_like($$select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'cash', 40), tests.part(2, 'card', -10)))$$, 'payment_mismatch', 'جزء سالب مرفوض');
select tests.throws_like($$select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'cash', 'NaN')))$$, 'payment_mismatch', 'NaN مرفوض');
select tests.throws_like($$select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'cash', 10.004), tests.part(2, 'card', 19.996)))$$, 'payment_mismatch', 'كسور الهللة مرفوضة');
select tests.throws_like($$select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'later', 30)))$$, 'paid_needs_method', 'لازم طريقة دفع');
select tests.throws_like($$select public.pay_order(tests.oid(2), '[]')$$, 'payment_mismatch', 'دفع من غير أجزاء مرفوض');
select tests.throws_like($$select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'transfer', 30) || jsonb_build_object('bank_account_id', gen_random_uuid())))$$, 'unknown_bank', 'حساب مش بتاع العربة مرفوض');
select tests.ok(tests.paid_sum(tests.oid(2)) = 0, 'المرفوض ما سابش أثر في الدفتر');
select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'cash', 10), tests.part(2, 'card', 20)));
select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'cash', 10), tests.part(2, 'card', 20))); -- دوستين ورا بعض
select tests.ok(tests.pays($$order_id = tests.oid(2)$$) = 2, 'دوستين على «ادفع» = دفعة واحدة');
select tests.ok((select payment_method from public.orders where id = tests.oid(2)) = 'card', 'المقسوم: الطريقة المعروضة = الجزء الأكبر');
select tests.throws_like($$select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(3, 'cash', 30)))$$, 'already_paid', 'جهاز تاني بيدفع نفس الطلب مرفوض');
select tests.throws_like($$select public.pay_order(tests.oid(2), jsonb_build_array(tests.part(1, 'card', 10), tests.part(2, 'cash', 20)))$$, 'already_paid', 'نفس الرقم بطريقة تانية ما بيعدّيش كأنه اتسجل');
select tests.ok((tests.shift_now() ->> 'cash')::numeric = 40 and (tests.shift_now() ->> 'card')::numeric = 20, 'الوردية: كل جزء بطريقته');
-- دفع كامل من غير ما الجهاز يبعت مبلغ: السيرفر بيحط الإجمالي
select tests.sell(tests.oid(3), 1);
select public.pay_order(tests.oid(3), jsonb_build_array(jsonb_build_object('id', tests.pid(4), 'method', 'transfer', 'bank_account_id', bank))) from l;
select tests.ok(tests.paid_sum(tests.oid(3)) = 10, 'من غير مبلغ = الإجمالي من السيرفر');
select tests.throws_like($$select public.pay_order(tests.oid(999), '[]')$$, 'forbidden', 'طلب مش موجود');
-- مقسوم من أول الطلب
select tests.sell(tests.oid(4), 2, jsonb_build_object('parts', jsonb_build_array(tests.part(5, 'cash', 15), tests.part(6, 'card', 5))));
select tests.ok(tests.paid_sum(tests.oid(4)) = 20 and (select payment_method from public.orders where id = tests.oid(4)) = 'cash', 'طلب مقسوم من الأول');

-- التحريك
select tests.throws_like($$select public.advance_order(tests.oid(1), 'cancelled')$$, 'invalid_transition', 'الإلغاء من دالته بس');
select tests.throws_like($$select public.advance_order(tests.oid(1), 'delivered')$$, 'invalid_transition', 'من جديد لمتسلّم مرفوض');
select public.advance_order(tests.oid(1), 'ready');
select public.advance_order(tests.oid(1), 'delivered');
select tests.throws_like($$select public.advance_order(tests.oid(1), 'ready')$$, 'order_closed', 'المتسلّم مقفول');
-- الكمية
select tests.throws_like($$select tests.sell(gen_random_uuid(), 0)$$, 'invalid_qty', 'كمية صفر');
select tests.throws_like($$select tests.sell(gen_random_uuid(), -2)$$, 'invalid_qty', 'كمية سالبة');
select tests.throws_like($$select tests.sell(gen_random_uuid(), 100)$$, 'invalid_qty', 'كمية أكتر من 99');
reset role;

-- تغيير الطريقة: مدير وبسبب
select tests.login('00000000-0000-0000-0000-000000000901');
set role authenticated;
select tests.throws_like($$select public.change_payment_method(tests.oid(1), 'card', null, '  ')$$, 'reason_required', 'لازم سبب');
select tests.throws_like($$select public.change_payment_method(tests.oid(1), 'later', null, 'x')$$, 'paid_needs_method', 'ما يرجعش «بعدين»');
select public.change_payment_method(tests.oid(1), 'card', null, 'المندوب داس غلط');
select public.change_payment_method(tests.oid(1), 'card', null, 'المندوب داس غلط'); -- دوستين
select tests.ok((select array_agg(method || ':' || amount order by amount) from public.payments where order_id = tests.oid(1) and kind = 'correction') = array['cash:-30.00', 'card:30.00'], 'التصحيح = سطر سالب بالقديم وموجب بالجديد');
select tests.ok(exists (select 1 from public.audit_log where entity_id = tests.oid(1)::text and action = 'payment_method' and data ->> 'reason' = 'المندوب داس غلط'
  and data -> 'from' -> 0 ->> 'method' = 'cash' and data -> 'to' ->> 'method' = 'card'), 'التصحيح في سجل العمليات من/إلى وبسببه');
select tests.ok((tests.shift_now() ->> 'expected_cash')::numeric = 100 + 40 + 15 - 30, 'المفروض في الدرج نقص بالتصحيح');

-- إلغاء مقسوم: كل جزء يرجع بطريقته
select tests.throws_like($$select public.cancel_order(tests.oid(2), 'اتأخر', null)$$, 'refund_choice_required', 'المدير لازم يقول الفلوس رجعت ولا لأ');
select tests.throws_like($$select public.cancel_order(tests.oid(2), ' ', true)$$, 'cancel_requires_reason', 'الإلغاء بسبب');
select public.cancel_order(tests.oid(2), 'اتأخر', true);
select tests.ok((select array_agg(method || ':' || amount order by amount) from public.payments where order_id = tests.oid(2) and kind = 'refund') = array['card:-20.00', 'cash:-10.00'], 'المقسوم رجع كل جزء بطريقته');
select tests.throws_like($$select public.cancel_order(tests.oid(2), 'تاني', true)$$, 'order_closed', 'ما يترجعش مرتين');
select tests.ok(tests.pays($$order_id = tests.oid(2) and kind = 'refund'$$) = 2, 'مرتجع واحد بس');
select tests.throws_like($$select public.change_payment_method(tests.oid(2), 'cash', null, 'x')$$, 'not_paid', 'المرتجع ما تتغيرش طريقته');
reset role;
select tests.ok((select count(*) from tests.check_invariants((select t from l))) = 0, 'الثوابت سليمة بعد الدفع والتصحيح والإلغاء');

-- تصحيح طلب وردية اتقفلت: ما تتغيرش، والفرق في الوردية الجديدة
select tests.login('00000000-0000-0000-0000-000000000902');
set role authenticated;
select tests.sell(tests.oid(5), 5, '{"paid": true, "payment_method": "cash"}');
create temp table sh1 as select s.id, public.close_shift(s.id, 165) r from public.shifts s where closed_at is null;
select public.open_shift(t, k, 0) from l;
reset role;
grant select on sh1 to authenticated;
select tests.ok((select (r ->> 'expected_cash')::numeric from sh1) = 100 + 40 + 15 - 30 - 10 + 50, 'الكاش المفروض من الدفتر');
create temp table before1 as select summary, expected_cash from public.shifts where id = (select id from sh1);
select tests.login('00000000-0000-0000-0000-000000000901');
set role authenticated;
select public.change_payment_method(tests.oid(5), 'transfer', (select bank from l), 'اتحوّل بنكي');
select tests.ok((tests.shift_now() ->> 'expected_cash')::numeric = -50 and (tests.shift_now() ->> 'cash_corrections')::numeric = -50, 'التصحيح في الوردية الجديدة');
select tests.ok((public.shift_summary((select id from sh1)) ->> 'late_cash')::numeric = 0, 'وردية امبارح ما دخلهاش حاجة');
reset role;
select tests.ok((select (s.summary, s.expected_cash) = (b.summary, b.expected_cash) from public.shifts s, before1 b where s.id = (select id from sh1)), 'وردية امبارح ما اتغيرتش');

-- ---------- 4) بدون نت ----------
-- وردية من 5 ساعات لساعتين فاتوا، والجديدة من بعدها
update public.shifts set closed_at = clock_timestamp(), summary = '{}', expected_cash = 0, counted_cash = 0 where truck_id = (select k2 from l) and closed_at is null;
select tests.login('00000000-0000-0000-0000-000000000904');
set role authenticated;
create temp table sh2 as select (public.open_shift(t, k2, 0)).id a, null::uuid b from l;
select public.close_shift(a, 0) from sh2;
update sh2 set b = (select (public.open_shift(t, k2, 0)).id from l);
reset role;
grant select on sh2 to authenticated;
update public.shifts set opened_at = now() - interval '5 hours', closed_at = now() - interval '2 hours' where id = (select a from sh2);
update public.shifts set opened_at = now() - interval '110 minutes' where id = (select b from sh2);
create or replace function tests.sell2(oid uuid, x jsonb) returns public.orders language sql as $$
  select public.place_order(t, jsonb_build_object('id', oid, 'truck_id', k2, 'paid', true, 'payment_method', 'cash',
    'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', 1))) || x) from l $$;
grant execute on function tests.sell2(uuid, jsonb) to authenticated;
select tests.login('00000000-0000-0000-0000-000000000904');
set role authenticated;
select tests.sell2(tests.oid(10), jsonb_build_object('device_created_at', now() - interval '3 hours'));
select tests.ok((public.shift_summary((select a from sh2)) ->> 'late_cash')::numeric = 10, 'F-2: كاش قبل التقفيل اترفع بعده = late_cash');
select tests.ok((public.shift_summary((select a from sh2)) ->> 'expected_cash')::numeric = 0, 'الوردية المقفولة ما اتغيرتش');
select tests.ok((public.shift_summary((select a from sh2)) ->> 'corrected_difference')::numeric = -10, 'الفرق المصحح = الفرق − late_cash');
select tests.ok((tests.shift_nums((select b from sh2)) ->> 'expected_cash')::numeric = 0, 'F-2: الوردية الجديدة صفر');
select tests.ok((select paid_at from public.orders where id = tests.oid(10)) < now() - interval '170 minutes', 'وقت الدفع = وقت الجهاز');
-- ساعة الجهاز لقدّام
select tests.sell2(tests.oid(11), jsonb_build_object('device_created_at', now() + interval '3 hours'));
select tests.ok((select paid_at between now() - interval '1 minute' and now() from public.orders where id = tests.oid(11)), 'ساعة لقدّام ← وقت السيرفر');
-- ساعة الجهاز متأخرة 3 ساعات بس الطلب اتعمل دلوقتي: sent_at بيصحّح الفرق
select tests.sell2(tests.oid(12), jsonb_build_object('device_created_at', now() - interval '3 hours', 'sent_at', now() - interval '3 hours' + interval '1 second'));
select tests.ok((select paid_at > now() - interval '1 minute' from public.orders where id = tests.oid(12)), 'ساعة الجهاز الغلط بتتصحّح من وقت الإرسال');
select tests.ok((tests.shift_nums((select b from sh2)) ->> 'cash')::numeric = 20, 'الاتنين في الوردية المفتوحة');
-- أقدم من 24 ساعة
select tests.sell2(tests.oid(13), jsonb_build_object('device_created_at', now() - interval '30 hours'));
reset role;
select tests.ok((select paid_at > now() - interval '1 minute' from public.orders where id = tests.oid(13))
  and exists (select 1 from public.audit_log where entity_id = tests.oid(13)::text and action = 'late_upload'), 'أقدم من يوم ← وقت الرفع وسطر late_upload');
select tests.ok(not exists (select 1 from public.audit_log where entity_id = tests.oid(10)::text and action = 'late_upload'), 'جوه 24 ساعة: مفيش late_upload');

-- تأخير الساعة عشان الكاش يقع بين ورديتين: بيدخل الوردية المفتوحة ويتسجل
select tests.login('00000000-0000-0000-0000-000000000904');
set role authenticated;
select tests.sell2(tests.oid(14), jsonb_build_object('device_created_at', now() - interval '115 minutes'));
select tests.ok((tests.shift_nums((select b from sh2)) ->> 'cash')::numeric = 40, 'كاش بين ورديتين ما بيختفيش: على الوردية المفتوحة');
reset role;
select tests.ok(exists (select 1 from public.audit_log where entity_id = tests.oid(14)::text and action = 'outside_shift'), 'وبيتسجل للمالك');
select tests.ok(exists (select 1 from public.audit_log where entity_id = tests.oid(10)::text and action = 'late_cash'), 'كاش على وردية مقفولة بيتسجل للمالك');
select tests.ok(not exists (select 1 from public.audit_log where entity_id = tests.oid(12)::text and action in ('late_cash', 'outside_shift')), 'البيع العادي من غير تنبيه');

-- أرقام مش أرقام، وطلب بصفر
select tests.throws($$update public.products set price = 'NaN' where id = (select p from l)$$, 'سعر NaN مرفوض');
create temp table free as select gen_random_uuid() id;
grant select on free to authenticated;
insert into public.products (id, tenant_id, name, price, cost) select f.id, t, 'ضيافة', 0, 1 from l, free f;
select tests.login('00000000-0000-0000-0000-000000000902');
set role authenticated;
select tests.ok((select client_total is null from tests.sell(tests.oid(15), 1, '{"client_total": "NaN"}')), 'إجمالي جهاز NaN ما بيتحفظش');
select public.place_order(t, jsonb_build_object('id', tests.oid(16), 'truck_id', k, 'items', jsonb_build_array(jsonb_build_object('product_id', f.id)))) from l, free f;
select public.pay_order(tests.oid(16), jsonb_build_array(tests.part(16, 'cash', 0)));
select public.pay_order(tests.oid(16), jsonb_build_array(tests.part(16, 'cash', 0)));
select tests.ok((select payment_status = 'paid' from public.orders where id = tests.oid(16)) and tests.paid_sum(tests.oid(16)) = 0, 'طلب بصفر: دوستين من غير خطأ ومن غير سطر');
reset role;

-- السعر اتغير والجهاز معاه منيو قديم
update public.products set price = 15, cost = 6 where id = (select p from l);
update public.product_prices set valid_from = now() - interval '2 days' where product_id = (select p from l) and price = 10;
update public.product_prices set valid_from = now() - interval '1 hour' where product_id = (select p from l) and price = 15;
select tests.login('00000000-0000-0000-0000-000000000902');
set role authenticated;
select tests.ok((select total from tests.sell(tests.oid(20), 1, jsonb_build_object('menu_at', now() - interval '3 hours', 'client_total', 10, 'paid', true, 'payment_method', 'cash'))) = 10, 'T-8: السعر اللي كان ساري وقت المنيو');
select tests.ok(tests.order_cost(tests.oid(20)) = 4, 'والتكلفة معاه');
select tests.ok((select total from tests.sell(tests.oid(21), 1, jsonb_build_object('menu_at', now(), 'client_total', 10))) = 15, 'سعر الجهاز نفسه ما بيتصدّقش');
select tests.ok((select total from tests.sell(tests.oid(22), 1, jsonb_build_object('menu_at', now() - interval '30 hours', 'client_total', 10))) = 15, 'منيو أقدم من 24 ساعة ← السعر الحالي');
select tests.ok((select total from tests.sell(tests.oid(23), 1, jsonb_build_object('menu_at', now() + interval '1 day'))) = 15, 'منيو من المستقبل ← السعر الحالي');
select tests.ok(tests.cnt('select * from public.product_prices') = 0, 'المندوب ما يشوفش تاريخ التكلفة');
select tests.throws_like($$insert into public.product_prices (tenant_id, product_id, price, cost) select t, p, 1, 1 from l$$, 'permission denied', 'المندوب ما يكتبش في تاريخ الأسعار');
reset role;
select tests.ok((select data -> 'items' -> 0 ->> 'used' from public.audit_log where entity_id = tests.oid(20)::text and action = 'old_price') = '10.00', 'سطر old_price');
select tests.ok((select count(*) from public.audit_log where entity_id = tests.oid(20)::text and action = 'price_mismatch') = 0, 'الإجمالي مطابق: مفيش price_mismatch');
select tests.ok((select (data ->> 'client_total')::numeric from public.audit_log where entity_id = tests.oid(21)::text and action = 'price_mismatch') = 10, 'سطر price_mismatch');
select tests.ok((select client_total from public.orders where id = tests.oid(21)) = 10, 'إجمالي الجهاز محفوظ على الطلب');
select tests.ok((select count(*) from public.product_prices where product_id = (select p from l)) = 2, 'تغيير السعر = سطر جديد');
update public.products set name = 'قهوة الدفتر ٢' where id = (select p from l);
select tests.ok((select count(*) from public.product_prices where product_id = (select p from l)) = 2, 'تغيير الاسم ما يعملش سطر سعر');

-- ---------- 5) الضريبة ----------
update public.tenants set vat_number = '310000000000003' where slug = 'ledger';
select tests.login('00000000-0000-0000-0000-000000000902');
set role authenticated;
select public.issue_invoice(tests.oid(20)); -- اتباع قبل التسجيل
select tests.ok((select vat = 0 and vat_number is null from public.invoices where order_id = tests.oid(20)), 'فاتورة بيع قبل التسجيل: من غير ضريبة');
select tests.sell(tests.oid(30), 2, '{"paid": true, "payment_method": "cash"}');
select tests.sell(tests.oid(31), 3, '{"paid": true, "payment_method": "card"}');
select tests.ok((select vat_amount from public.orders where id = tests.oid(30)) = round(30 * 15 / 115.0, 2), 'الضريبة اتخزنت وقت البيع');
select public.pay_order(tests.oid(22), jsonb_build_array(tests.part(22, 'cash', 15))); -- اتعمل قبل التسجيل واتدفع بعده
select tests.ok((select vat_amount from public.orders where id = tests.oid(22)) = round(15 * 15 / 115.0, 2), 'الضريبة حسب وقت الدفع');
select public.issue_invoice(tests.oid(22)); select public.issue_invoice(tests.oid(30)); select public.issue_invoice(tests.oid(31));
reset role;

-- ---------- 6) الإشعار الدائن ----------
select tests.login('00000000-0000-0000-0000-000000000901');
set role authenticated;
select public.advance_order(tests.oid(31), 'ready'); -- اتجهز (من غير «يتجهز») وبعدين اتلغى: هدر
select public.cancel_order(tests.oid(31), 'العميل رجّعه', true);
select public.cancel_order(tests.oid(30), 'غلط', true);
select tests.throws_like($$select public.cancel_order(tests.oid(31), 'تاني', true)$$, 'order_closed', 'إشعار واحد بس');
select tests.ok((select array_agg(c.number order by c.number) from public.credit_notes c) = array[1, 2]::bigint[], 'أرقام الإشعارات متسلسلة');
select tests.ok((select (c.total, c.vat) = (i.total, i.vat) and tests.tlv(c.qr_tlv, 4)::numeric = i.total from public.credit_notes c join public.invoices i on i.id = c.invoice_id where i.order_id = tests.oid(31)), 'الإشعار بنفس مبلغ وضريبة الفاتورة');
select tests.throws_like($$update public.credit_notes set total = 0$$, 'permission denied', 'الإشعار ما يتعدّلش');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.ok(tests.cnt($$select * from public.credit_notes where tenant_id = (select t from l)$$) = 0, 'مالك تاني ما يشوفش الإشعارات');
reset role;

-- التقرير = الفواتير − الإشعارات (I-7)، وكاش التقرير = كاش الورديات (I-4)
select tests.login('00000000-0000-0000-0000-000000000900');
set role authenticated;
create temp table rl as select public.profit_report(t, app.business_day(t, now()) - 2, app.business_day(t, now())) r from l;
reset role;
select tests.ok((select (r ->> 'vat')::numeric from rl) = (select sum(vat) from public.invoices where tenant_id = (select t from l)) - (select sum(vat) from public.credit_notes where tenant_id = (select t from l)), 'I-7: ضريبة التقرير = الفواتير − الإشعارات');
select tests.ok((select (r ->> 'vat')::numeric from rl) = round(15 * 15 / 115.0, 2), 'F-3: البيع اللي قبل التسجيل من غير ضريبة');
select tests.ok((select (r -> 'by_method' ->> 'cash')::numeric from rl) = (
  select sum(p.amount) from public.payments p where p.tenant_id = (select t from l) and p.method = 'cash' and p.shift_id is not null)
  and not exists (select 1 from public.payments where tenant_id = (select t from l) and shift_id is null), 'I-4: كاش التقرير = كاش الورديات');
select tests.ok((select (r ->> 'waste')::numeric from rl) = 18, 'الهدر = تكلفة اللي اتجهز واتلغى');
select tests.ok((select (r ->> 'refunds')::numeric from rl) = 30 + 30 + 45, 'المرتجع ظاهر للمالك');
select tests.ok((select (r ->> 'revenue')::numeric from rl) = (select sum(amount) from public.payments where tenant_id = (select t from l)), 'الإيراد = مجموع الدفتر');
select tests.ok((select (r ->> 'net')::numeric = (r ->> 'revenue')::numeric - (r ->> 'vat')::numeric - (r ->> 'cost')::numeric - (r ->> 'waste')::numeric - (r ->> 'expenses')::numeric from rl), 'الصافي من السيرفر');

-- الرقم الضريبي اتشال وفيه طلب عليه ضريبة: ما نطلعش فاتورة ناقصة
-- (في عملية واحدة، عشان الفاتورة التلقائية بتطلع مع آخر العملية)
select tests.login('00000000-0000-0000-0000-000000000902');
begin;
set local role authenticated;
select tests.sell(tests.oid(32), 1, '{"paid": true, "payment_method": "card"}');
reset role;
update public.tenants set vat_number = null where slug = 'ledger';
commit;
select tests.ok(exists (select 1 from public.audit_log where entity = 'einvoice' and action = 'invoice_failed' and entity_id = tests.oid(32)::text and data ->> 'error' = 'vat_number_missing'), 'الفاتورة التلقائية ما طلعتش: البيع تم والسبب متسجل');
select tests.login('00000000-0000-0000-0000-000000000902');
set role authenticated;
select tests.throws_like($$select public.issue_invoice(tests.oid(32))$$, 'vat_number_missing', 'فاتورة ضريبية من غير رقم مرفوضة');
reset role;

-- ---------- 7) يوم العربة ----------
select tests.ok(app.business_day(t, '2026-12-25 02:30+03') = '2026-12-24', 'بيع الجمعة 02:30 = الخميس') from l;
select tests.ok(app.business_day(t, '2026-12-25 04:01+03') = '2026-12-25', 'بيع 04:01 = الجمعة') from l;
select tests.ok(app.day_start(t, '2026-12-25') = '2026-12-25 04:00+03' and app.business_day(t, app.day_start(t, '2026-12-25')) = '2026-12-25', 'أول اليوم 4 الفجر') from l;
update public.tenants set day_cutoff = '00:00' where slug = 'ledger';
select tests.ok(app.business_day(t, '2026-12-25 02:30+03') = '2026-12-25', 'آخر اليوم بيتغير لكل عربة') from l;
update public.tenants set day_cutoff = '04:00' where slug = 'ledger';

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

-- مسح العميل كله لسه شغال (بالدفتر والفواتير والإشعارات)
begin;
delete from public.tenants where slug = 'ledger';
select tests.ok(not exists (select 1 from public.payments where tenant_id = (select t from l)), 'مسح العميل كله مسح دفتره');
rollback;

\o
\echo ALL LEDGER TESTS PASSED
