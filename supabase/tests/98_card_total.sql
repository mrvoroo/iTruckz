-- =====================================================================
-- إجمالي جهاز الشبكة: كاش اتسجل شبكة لازم يبان
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000088' || g)::uuid, 'ct' || g || '@test' from generate_series(6, 7) g;
select tests.as_user(886);
set role authenticated;
select public.create_tenant('عربة الشبكة', 'cardtotal', 'coffee', 'المالك');
reset role;
drop table if exists g;
create temp table g as select t.id t, (select id from public.trucks where tenant_id = t.id) k, null::uuid k2, gen_random_uuid() p, gen_random_uuid() bank from public.tenants t where slug = 'cardtotal';
grant select on g to authenticated, service_role;
insert into public.products (id, tenant_id, name, price, cost) select p, t, 'قهوة', 10, 4 from g;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id) select t, '00000000-0000-0000-0000-000000000887'::uuid, 'مندوب', 'runner'::app.member_role, k from g;
create or replace function tests.gid(n int) returns uuid language sql immutable as $$ select ('98c00000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
\set cash '{"paid": true, "payment_method": "cash"}'
\set card '{"paid": true, "payment_method": "card"}'

-- السرقة: 50 كاش اتسجلوا شبكة، و20 شبكة بجد. الدرج مظبوط
select tests.as_user(887);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.gsell(1, 5, :'card');
select tests.gsell(2, 2, :'card');
select tests.ok(not (public.shift_summary(tests.gshift()) ?| array['card', 'expected_card', 'corrected_card']), 'قبل التقفيل المندوب ما يشوفش المسجل شبكة');
select tests.throws_like($$select public.close_shift(tests.gshift(), 0, null, 'NaN')$$, 'invalid_amount', 'إجمالي مش رقم مرفوض');
select tests.throws_like($$select public.close_shift(tests.gshift(), 0, null, -1)$$, 'invalid_amount', 'إجمالي سالب مرفوض');
create temp table z1 as select tests.gshift() id;
create temp table z1r as select public.close_shift(id, 0, null, 20) r from z1;
select tests.ok((select (r ->> 'difference')::numeric = 0 and not (r ?| array['card', 'expected_card', 'card_difference']) from z1r), 'الدرج مظبوط، والمندوب ما يرجعلوش فرق الشبكة');
select tests.ok((select not (summary ?| array['card', 'expected_card', 'card_difference']) from public.shifts where id = (select id from z1)), 'ولا من صف الوردية');
select tests.ok(not (public.shift_summary((select id from z1)) ?| array['card', 'corrected_card', 'corrected_card_difference']), 'ولا من ملخصها');
select tests.throws_like($$select public.close_shift((select id from z1), 0, null, 70)$$, 'shift_closed', 'الإجمالي نهائي');
select tests.throws_like($$update public.shifts set counted_card = 70$$, 'permission denied', 'وما يتعدلش من بره الدالة');
reset role;
select tests.ok(tests.galert('card_short', '-50') = 1 and tests.galert('shortage') = 0, 'كاش اتسجل شبكة: تنبيه بالمبلغ حتى والدرج مظبوط');
select tests.ok((select (data ->> 'card_difference')::numeric = -50 from public.audit_log where entity = 'shift' and action = 'close' and entity_id = (select id::text from z1)), 'والفرق في السجل');

-- سابها فاضية وفيه بيع شبكة
select tests.as_user(887);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.gsell(3, 1, :'card');
select public.close_shift(tests.gshift(), 0);
reset role;
select tests.ok(tests.galert('card_uncounted') = 1, 'ساب الإجمالي فاضي: تنبيه');

-- مطابق، ومن غير شبكة: ولا تنبيه. وأقل من ريال زي بعض
select tests.as_user(887);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.gsell(4, 3, :'card');
select public.close_shift(tests.gshift(), 0, null, 29.5);
select public.open_shift(t, k, 0) from g;
select tests.gsell(5, 1, :'cash');
create temp table z4 as select tests.gshift() id;
select public.close_shift(id, 10, null, null) from z4;
reset role;
select tests.ok((select count(*) = 2 from public.alerts a where a.tenant_id = (select t from g) and a.kind like 'card%'), 'المطابق واللي من غير شبكة: ولا تنبيه');

-- شبكة اتسجلت كاش: الجهاز زايد. والمدير بيصحح في وردية بعدها: ما تتأثرش
select tests.as_user(887);
set role authenticated;
select public.open_shift(t, k, 10) from g;
reset role;
select tests.as_user(886);
set role authenticated;
select public.change_payment_method(tests.gid(5), 'card', null, 'غلط');
reset role;
select tests.as_user(887);
set role authenticated;
create temp table z5 as select tests.gshift() id;
select public.close_shift(id, 0, null, 10) from z5;
reset role;
select tests.ok((select (data ->> 'expected_card')::numeric = 0 and (data ->> 'card')::numeric = 10 from public.audit_log where entity = 'shift' and action = 'close' and entity_id = (select id::text from z5)), 'تصحيح طلب من وردية قديمة ما يتحسبش على جهاز النهارده');
select tests.ok(tests.galert('card_over', '10') = 1, 'الجهاز زايد: تنبيه');

-- المالك يشوفها في التقرير
select tests.as_user(886);
set role authenticated;
select tests.ok((select (x ->> 'card')::numeric = 70 and (x ->> 'card_counted')::numeric = 20 and (x ->> 'card_difference')::numeric = -50
  from g, jsonb_array_elements(public.cash_flow_report(t, current_date - 2, current_date + 1) -> 'shifts') x where x ->> 'id' = (select id::text from z1)), 'وفي تقرير الكاش');
select tests.ok((public.shift_summary((select id from z1)) ->> 'corrected_card_difference')::numeric = -50, 'وفي ملخص الوردية');
reset role;
