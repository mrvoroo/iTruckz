-- =====================================================================
-- المرحلة 2: الوردية ومنع السرقة. كل نداء مباشر للداتابيز بحساب كل دور.
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000095' || g)::uuid, 'g' || g || '@test' from generate_series(0, 6) g;
select tests.login('00000000-0000-0000-0000-000000000950');
set role authenticated;
select public.create_tenant('عربة الوردية', 'guard', 'coffee', 'المالك');
reset role;
create temp table g as
select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() k2, gen_random_uuid() p, gen_random_uuid() bank from public.tenants t where slug = 'guard';
grant select on g to authenticated, service_role;
insert into public.trucks (id, tenant_id, name) select k2, t, 'العربة 2' from g;
insert into public.products (id, tenant_id, name, price, cost) select p, t, 'قهوة الوردية', 10, 4 from g;
insert into public.bank_accounts (id, tenant_id, label, account) select bank, t, 'الأهلي', 'SA22' from g;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-000000000951'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from g union all
select t, '00000000-0000-0000-0000-000000000952'::uuid, 'مندوب', 'runner', k from g union all
select t, '00000000-0000-0000-0000-000000000953'::uuid, 'مطبخ', 'kitchen', k from g union all
select t, '00000000-0000-0000-0000-000000000954'::uuid, 'مندوب 2', 'runner', k2 from g union all
select t, '00000000-0000-0000-0000-000000000955'::uuid, 'مندوب المساء', 'runner', k from g;

create or replace function tests.as_user(n int) returns void language sql as $$ select tests.login(('00000000-0000-0000-0000-000000000' || n)::uuid) $$;
create or replace function tests.gid(n int) returns uuid language sql immutable as $$ select ('95000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function tests.gsell(n int, qty int, x jsonb default '{}') returns public.orders language sql as $$
  select public.place_order(t, jsonb_build_object('id', tests.gid(n), 'truck_id', k, 'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', qty))) || x) from g
$$;
create or replace function tests.gpay(n int, m text) returns public.orders language sql as $$
  select public.pay_order(tests.gid(n), jsonb_build_array(jsonb_build_object('method', m, 'bank_account_id', case when m = 'transfer' then (select bank from g) end))) $$;
-- الوردية المفتوحة على العربة 1، وتنبيهات النوع ده (من غير RLS)
create or replace function tests.gshift() returns uuid language sql security definer as $$ select id from public.shifts where closed_at is null and truck_id = (select k from g) $$;
create or replace function tests.galert(p_kind text, p_like text default '') returns bigint language sql security definer as $$
  select count(*) from public.alerts where tenant_id = (select t from g) and kind = p_kind and data::text like '%' || p_like || '%' $$;
create or replace function tests.gexpected() returns numeric language sql security definer as $$
  select (app.shift_numbers(s, now()) ->> 'expected_cash')::numeric from public.shifts s where id = tests.gshift() $$;
grant execute on all functions in schema tests to authenticated, service_role;
\set cash '{"paid": true, "payment_method": "cash"}'
\set card '{"paid": true, "payment_method": "card"}'

-- ---------- T-5: مفيش كاش من غير وردية ----------
select tests.as_user(952);
set role authenticated;
select tests.throws_like($$select tests.gsell(1, 1, '{"paid": true, "payment_method": "cash"}')$$, 'shift_required', 'T-5: بيع كاش من غير وردية مرفوض');
select tests.throws_like($$select tests.gsell(1, 1, '{"parts": [{"method": "card", "amount": 5}, {"method": "cash", "amount": 5}]}')$$, 'shift_required', 'T-5: جزء كاش من غير وردية مرفوض');
select tests.ok(tests.cnt('select id from public.orders') = 0, 'T-5: المرفوض ما سابش طلب');
select tests.gsell(1, 1);
select tests.throws_like($$select tests.gpay(1, 'cash')$$, 'shift_required', 'T-5: قبض كاش من غير وردية مرفوض');
select tests.gpay(1, 'card');
select tests.ok((select payment_status from public.orders where id = tests.gid(1)) = 'paid', 'الشبكة ما تحتاجش وردية');
-- بدون نت: العميل دفع ومشي، فالطلب يتقبل بعلامة
select tests.gsell(2, 1, :'cash'::jsonb || '{"offline": true}');
reset role;
select tests.ok((select shift_id is null from public.payments where order_id = tests.gid(2)) and exists (
  select 1 from public.audit_log where entity_id = tests.gid(2)::text and action = 'no_shift'), 'T-5: كاش بدون نت من غير وردية: اتقبل وعليه no_shift');
select tests.ok(tests.galert('no_shift') = 1, 'T-5: وبيظهر للمالك');
select tests.ok(tests.galert('off_hours') = 0, 'عربة لسه ما فتحتش ولا وردية: مفيش «شغل بره الوقت»');

-- ---------- فتح الوردية ----------
select tests.as_user(953);
set role authenticated;
select tests.throws_like($$select public.open_shift(t, k, 0) from g$$, 'forbidden', 'المطبخ ما يفتحش وردية');
reset role;
select tests.as_user(952);
set role authenticated;
select tests.throws_like($$select public.open_shift(t, k, 'NaN') from g$$, 'invalid_amount', 'فكّة مش رقم مرفوضة');
create temp table s1 as select (public.open_shift(t, k, 100)).* from g;
select tests.ok((select (public.open_shift(t, k, 100)).id from g) = (select id from s1), 'نفس الشخص داس مرتين: نفس الوردية');
reset role;
grant select on s1 to authenticated, service_role;
select tests.as_user(955);
set role authenticated;
select tests.throws_like($$select public.open_shift(t, k, 100) from g$$, 'shift_already_open', 'الجهاز التاني ياخد shift_already_open');
reset role;
select tests.ok((select opening_gap from public.shifts where id = (select id from s1)) is null, 'أول وردية: مفيش مقارنة');

-- ---------- T-6: العدّ قبل الرقم ----------
select tests.as_user(952);
set role authenticated;
select tests.gsell(3, 3, :'cash');
select tests.gsell(4, 2, :'card');
select tests.ok(public.shift_summary((select id from s1)) ? 'blind' and not public.shift_summary((select id from s1)) ?| array['expected_cash', 'cash', 'card', 'paid_count', 'cash_refunds', 'cash_corrections'],
  'T-6: المندوب ما يشوفش المفروض ولا مبيعات الكاش قبل العدّ');
select tests.ok(tests.cnt('select id from public.payments') = 0, 'T-6: ولا يجمعها من الدفتر مباشرة');
reset role;
select tests.as_user(953);
set role authenticated;
select tests.throws_like($$select public.shift_summary((select id from s1))$$, 'forbidden', 'T-6: المطبخ ما يشوفش أرقام الوردية');
select tests.ok(tests.cnt('select id from public.shifts') = 0 and tests.cnt('select id from public.payments') = 0, 'T-6: ولا الجداول');
reset role;
select tests.as_user(951);
set role authenticated;
select tests.ok((public.shift_summary((select id from s1)) ->> 'expected_cash')::numeric = 130, 'المدير يشوف المفروض');
select tests.ok(tests.cnt('select id from public.payments') > 0, 'المدير يقرا الدفتر');
reset role;
-- المدير يقفل العدّ الأعمى
select tests.as_user(952);
set role authenticated;
select tests.throws_like($$select public.set_alert_rules(t, '{"blind_count": false}') from g$$, 'forbidden', 'المندوب ما يغيّرش القواعد');
select tests.throws_like($$update public.alert_rules set blind_count = false$$, 'permission denied', 'ولا بـ update مباشر');
reset role;
select tests.as_user(950);
set role authenticated;
select public.set_alert_rules(t, '{"blind_count": false}') from g;
select tests.throws_like($$select public.set_alert_rules(t, '{"shortage_limit": -5}') from g$$, 'invalid_rule', 'رقم غلط في القواعد مرفوض');
select tests.throws_like($$select public.set_alert_rules(t, '{"open_hours": 9999}') from g$$, 'invalid_rule', 'رقم ضخم مرفوض');
reset role;
select tests.as_user(952);
set role authenticated;
select tests.ok((public.shift_summary((select id from s1)) ->> 'expected_cash')::numeric = 130, 'لو المدير قفل العدّ الأعمى: المندوب يشوف');
reset role;
select tests.ok(tests.galert('rules_changed') = 1 and exists (select 1 from public.audit_log where tenant_id = (select t from g) and entity = 'rules'), 'تغيير القواعد في السجل وتنبيه للمالك');
select tests.as_user(950);
set role authenticated;
select public.set_alert_rules(t, '{"blind_count": true}') from g;
reset role;

-- ---------- T-11: حركة الدرج ----------
select tests.as_user(952);
set role authenticated;
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'expense', 20, null, 'ثلج')$$, 'category_required', 'المصروف لازم بند');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'expense', 20, 'supplies', '  ')$$, 'note_required', 'المندوب لازم يكتب المصروف راح في إيه');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'expense', -20, 'supplies', 'ثلج')$$, 'invalid_amount', 'مبلغ سالب مرفوض');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'in', 'NaN', null, 'x')$$, 'invalid_amount', 'NaN مرفوض');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'in', 1.005, null, 'x')$$, 'invalid_amount', 'كسور الهللة مرفوضة');
select public.add_cash_movement((select id from s1), 'expense', 20, 'supplies', 'ثلج');
select public.add_cash_movement((select id from s1), 'in', 50, null, 'فكّة زيادة');
select tests.ok((public.shift_summary((select id from s1)) ->> 'cash_expenses')::numeric = 20, 'المندوب يشوف اللي هو سجّله بس');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'handover', 60, null, 'للمالك')$$, 'pin_required', 'المندوب ما يسلّمش من غير رمز المستلم');
select tests.throws_like($$select public.record_handover((select id from s1), 60, null, auth.uid(), (select id from public.memberships where role = 'admin'))$$, 'permission denied', 'ولا ينادّي دالة التسليم مباشرة');
select tests.throws_like($$insert into public.cash_movements (tenant_id, truck_id, shift_id, kind, amount) select t, k, (select id from s1), 'handover', 60 from g$$, 'permission denied', 'ولا يكتب في الجدول');
select tests.throws_like($$update public.cash_movements set amount = 1$$, 'permission denied', 'ولا يعدّل حركة');
select tests.throws_like($$delete from public.cash_movements$$, 'permission denied', 'ولا يمسح حركة');
select tests.throws_like($$select public.void_cash_movement((select id from public.cash_movements where kind = 'expense'), 'x')$$, 'forbidden', 'ولا يتراجع عن حركة');
reset role;
select tests.ok(tests.gexpected() = 100 + 30 - 20 + 50, 'T-11: المفروض = الفكّة + كاش + داخل − مصروف');
select tests.ok((select (e.amount, e.category::text, e.created_by, e.truck_id) = (20.00, 'supplies', '00000000-0000-0000-0000-000000000952'::uuid, (select k from g)) from public.expenses e where e.tenant_id = (select t from g)),
  'T-11: ومصروف واحد باسم المندوب');
select tests.throws_like($$update public.cash_movements set amount = 1$$, 'cash_movements_immutable', 'حركة الدرج ما بتتعدّلش من أي حد');
select tests.throws_like($$truncate public.cash_movements$$, 'cash_movements_immutable', 'ولا بتتفرّغ');

-- التسليم: السيرفر بعد ما يتأكد من رمز المستلم
create temp table adm as select (select id from public.memberships where user_id = '00000000-0000-0000-0000-000000000951') admin_m, (select id from public.memberships where user_id = '00000000-0000-0000-0000-000000000955') runner_m,
  (select m.id from public.memberships m join public.tenants x on x.id = m.tenant_id where x.slug = 'coffee-b' and m.role = 'owner') other_m;
grant select on adm to authenticated, service_role;
select set_config('request.jwt.claims', '', false);
set role service_role;
select public.record_handover((select id from s1), 60, 'نص اليوم', '00000000-0000-0000-0000-000000000952', (select admin_m from adm));
select tests.throws_like($$select public.record_handover((select id from s1), 5, null, '00000000-0000-0000-0000-000000000952', (select runner_m from adm))$$, 'invalid_receiver', 'المستلم لازم مدير');
select tests.throws_like($$select public.record_handover((select id from s1), 5, null, '00000000-0000-0000-0000-000000000952', (select other_m from adm))$$, 'invalid_receiver', 'مستلم من عميل تاني مرفوض');
select tests.throws_like($$select public.record_handover((select id from s1), 5, null, '00000000-0000-0000-0000-000000000954', (select admin_m from adm))$$, 'forbidden', 'مندوب عربة تانية ما يسلّمش من الدرج ده');
select tests.throws_like($$select public.record_handover((select id from s1), 5, null, '00000000-0000-0000-0000-000000000953', (select admin_m from adm))$$, 'forbidden', 'المطبخ ما يسلّمش');
reset role;
select tests.ok(tests.gexpected() = 160 - 60, 'التسليم بينقص المفروض');
select tests.ok((select (by, received_by) = ('00000000-0000-0000-0000-000000000952'::uuid, '00000000-0000-0000-0000-000000000951'::uuid) from public.cash_movements where kind = 'handover'), 'التسليم فيه اسم اللي سلّم واللي استلم');

-- العزل
select tests.as_user(954);
set role authenticated;
select tests.ok(tests.cnt('select id from public.cash_movements') = 0, 'مندوب عربة تانية ما يشوفش حركة الدرج');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'in', 5, null, 'x')$$, 'forbidden', 'ولا يسجل عليها');
reset role;
select tests.as_user(953);
set role authenticated;
select tests.ok(tests.cnt('select id from public.cash_movements') = 0, 'المطبخ ما يشوفش حركة الدرج');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'in', 5, null, 'x')$$, 'forbidden', 'ولا يسجل عليها');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.ok(tests.cnt($$select id from public.cash_movements where tenant_id = (select t from g)$$) = 0 and tests.cnt($$select id from public.alerts where tenant_id = (select t from g)$$) = 0
  and tests.cnt($$select tenant_id from public.alert_rules where tenant_id = (select t from g)$$) = 0 and tests.cnt($$select id from public.rejected_orders where tenant_id = (select t from g)$$) = 0, 'مالك تاني ما يشوفش أي جدول جديد');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'in', 5, null, 'x')$$, 'forbidden', 'مالك تاني ما يسجلش حركة');
select tests.throws_like($$select public.set_alert_rules((select t from g), '{}')$$, 'forbidden', 'مالك تاني ما يغيّرش القواعد');
select tests.throws_like($$select public.scan_alerts((select t from g))$$, 'forbidden', 'مالك تاني ما يفحصش');
select tests.throws_like($$select * from public.products_with_cost((select t from g))$$, 'forbidden', 'مالك تاني ما ياخدش التكلفة');
select tests.throws_like($$select public.active_phones((select t from g))$$, 'forbidden', 'مالك تاني ما ياخدش الجوالات');
select tests.throws_like($$select public.report_rejected((select t from g), '{"id": "95000000-0000-0000-0000-000000000900"}', 'x')$$, 'forbidden', 'مالك تاني ما يرفعش مرفوض');
reset role;

-- مصروف الدرج ما يتمسحش من شاشة المصاريف، والمدير يتراجع بحركة عكسية
select tests.as_user(951);
set role authenticated;
select tests.throws_like($$delete from public.expenses where tenant_id = (select t from g)$$, 'expense_locked', 'مصروف الدرج ما يتمسحش لوحده');
select tests.throws_like($$update public.expenses set amount = 1 where tenant_id = (select t from g)$$, 'expense_locked', 'ولا يتعدّل');
select tests.throws_like($$select public.void_cash_movement((select id from public.cash_movements where kind = 'expense'), ' ')$$, 'reason_required', 'التراجع بسبب');
select public.void_cash_movement((select id from public.cash_movements where kind = 'expense'), 'المبلغ غلط');
select tests.throws_like($$select public.void_cash_movement((select id from public.cash_movements where kind = 'expense' and amount > 0), 'تاني')$$, 'already_voided', 'التراجع مرة واحدة');
select tests.throws_like($$select public.void_cash_movement((select id from public.cash_movements where kind = 'expense' and amount < 0), 'تاني')$$, 'already_voided', 'التراجع نفسه ما يترجعش');
reset role;
select tests.ok(tests.gexpected() = 120 and not exists (select 1 from public.expenses where tenant_id = (select t from g)), 'التراجع رجّع المبلغ وشال المصروف');
select tests.as_user(952);
set role authenticated;
select public.add_cash_movement((select id from s1), 'expense', 15, 'supplies', 'ثلج');
reset role;

-- المدير بيسجل إنه استلم بنفسه (المالك ملوش رمز)
select tests.as_user(950);
set role authenticated;
select public.add_cash_movement((select id from s1), 'handover', 5, null, null);
reset role;
select tests.ok((select received_by = '00000000-0000-0000-0000-000000000950' from public.cash_movements where kind = 'handover' and amount = 5), 'المالك استلم من جواله');
select tests.ok(tests.gexpected() = 100, 'المفروض بعد كل الحركات');

-- ---------- T-10 وتنبيهات الإلغاء والدفع ----------
select tests.as_user(952);
set role authenticated;
select tests.gsell(5, 1);
select public.cancel_order(tests.gid(5), 'العميل مشي', null);
select tests.ok(tests.galert('cancel_after_prep') = 0, 'إلغاء قبل التجهيز: مفيش تنبيه');
select tests.gsell(6, 1);
select public.advance_order(tests.gid(6), 'ready');
select public.cancel_order(tests.gid(6), 'العميل مشي', null);
select tests.ok(tests.galert('cancel_after_prep') = 1, 'T-10: إلغاء بعد التجهيز بيطلّع تنبيه');
select tests.ok(tests.galert('many_cancels') = 0, 'إلغاءين بس: مفيش «إلغاء كتير»');
select tests.gsell(7, 1);
select public.cancel_order(tests.gid(7), 'غلط', null);
select tests.ok(tests.galert('many_cancels') = 1, 'T-10: 3 إلغاءات من 7 طلبات = «إلغاء كتير»');
reset role;
-- 3 إلغاءات من 100 طلب: طبيعي (مندوب المساء)
insert into public.orders (id, tenant_id, truck_id, number, business_day, created_by) select tests.gid(1000 + i), t, k, 1000 + i, app.business_day(t, now()), '00000000-0000-0000-0000-000000000955' from g, generate_series(1, 100) i;
select tests.as_user(955);
set role authenticated;
select public.cancel_order(tests.gid(1000 + i), 'غلط', null) from generate_series(1, 3) i;
reset role;
select tests.ok(tests.galert('many_cancels') = 1, '3 من 100 = أقل من 5%: مفيش تنبيه');
delete from public.orders where id between tests.gid(1001) and tests.gid(1100);

select tests.ok(tests.galert('method_change') = 0, 'من غير تصحيح: مفيش تنبيه');
select tests.as_user(951);
set role authenticated;
select tests.gsell(8, 1, :'cash');
select public.change_payment_method(tests.gid(8), 'card', null, 'غلطة');
reset role;
select tests.ok(tests.galert('method_change') = 1, 'تغيير طريقة الدفع بيطلّع تنبيه');

-- طلب جاهز وما اتدفعش
select tests.as_user(952);
set role authenticated;
select tests.gsell(9, 1); select public.advance_order(tests.gid(9), 'ready');
select tests.gsell(10, 1); select public.advance_order(tests.gid(10), 'ready');
select tests.throws_like($$select public.scan_alerts(t) from g$$, 'forbidden', 'المندوب ما يشغّلش الفحص');
reset role;
update public.orders set ready_at = now() - interval '31 minutes' where id = tests.gid(9);
update public.orders set ready_at = now() - interval '29 minutes' where id = tests.gid(10);
select tests.as_user(951);
set role authenticated;
select public.scan_alerts(t) from g;
select public.scan_alerts(t) from g;
reset role;
select tests.ok(tests.galert('ready_unpaid') = 1 and tests.galert('ready_unpaid', tests.gid(9)::text) = 1, 'جاهز من 31 دقيقة = تنبيه واحد، ومن 29 = لأ');
select tests.as_user(952);
set role authenticated;
select tests.gpay(9, 'card'); select tests.gpay(10, 'card');
reset role;
update public.orders set ready_at = now() - interval '45 minutes' where id = tests.gid(10);
select tests.as_user(951);
set role authenticated;
select public.scan_alerts(t) from g;
reset role;
select tests.ok(tests.galert('ready_unpaid', tests.gid(10)::text) = 1, 'اتدفع بعد 45 دقيقة: التنبيه بيطلع برضه حتى لو المالك ما فتحش وقتها');

-- ---------- التقفيل والعجز ----------
select tests.as_user(952);
set role authenticated;
select tests.throws_like($$select public.close_shift((select id from s1), 'NaN')$$, 'invalid_amount', 'عدّ مش رقم مرفوض');
create temp table c1 as select public.close_shift((select id from s1), 90, 'ناقص 10') r;
select tests.ok((select (r ->> 'difference')::numeric = -10 and (r ->> 'expected_cash')::numeric = 100 from c1), 'بعد التأكيد المندوب يشوف الفرق');
select tests.throws_like($$select public.close_shift((select id from s1), 100)$$, 'shift_closed', 'العدّ نهائي');
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'in', 10, null, 'x')$$, 'shift_closed', 'مفيش حركة بعد التقفيل');
reset role;
select tests.ok(tests.galert('shortage') = 0, 'عجز 10 بالظبط: مفيش تنبيه (أكتر من 10 بس)');
select tests.as_user(951);
set role authenticated;
select tests.throws_like($$select public.void_cash_movement((select id from public.cash_movements where kind = 'in'), 'x')$$, 'shift_closed', 'وردية اتقفلت ما يتغيرش فيها حاجة');
-- المدير أخد 40 من كاش الوردية بعد التقفيل
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'handover', 91, null, null)$$, 'more_than_counted', 'ما يستلمش أكتر من اللي اتعدّ');
select public.add_cash_movement((select id from s1), 'handover', 40, null, null);
reset role;
select tests.ok((select (summary ->> 'expected_cash')::numeric = 100 from public.shifts where id = (select id from s1)), 'التسليم بعد التقفيل ما يغيّرش الوردية المقفولة');
select tests.as_user(951);
set role authenticated;
select tests.ok((public.shift_summary((select id from s1)) ->> 'late_cash')::numeric = 0 and (public.shift_summary((select id from s1)) ->> 'corrected_difference')::numeric = -10, 'ولا يبان كأنه كاش متأخر');
reset role;

-- ---------- T-7: فكّة الوردية الجديدة ----------
select tests.as_user(955);
set role authenticated;
create temp table s2 as select (public.open_shift(t, k, 45)).* from g;
reset role;
grant select on s2 to authenticated;
select tests.ok((select opening_gap = -5 and opened_by = '00000000-0000-0000-0000-000000000955' from public.shifts where id = (select id from s2)), 'T-7: 90 − 40 اتسلّم = 50، واتفتحت بـ 45: فرق −5 باسم اللي فتح');
select tests.ok(tests.galert('opening_gap') = 1, 'T-7: وتنبيه للمالك');
select tests.ok((select (data ->> 'opening_gap')::numeric = -5 from public.audit_log where entity = 'shift' and action = 'open' and entity_id = (select id::text from s2)), 'T-7: وفي السجل');
select tests.as_user(951);
set role authenticated;
select tests.throws_like($$select public.add_cash_movement((select id from s1), 'handover', 5, null, null)$$, 'shift_closed', 'بعد ما الجديدة اتفتحت: ما يتسلّمش من القديمة');
reset role;

-- عجز وعجز متكرر
select tests.as_user(955);
set role authenticated;
select public.close_shift((select id from s2), 34);
reset role;
select tests.ok(tests.galert('shortage') = 1, 'عجز 11 = تنبيه');
create or replace function tests.gshort(p_short numeric) returns void language sql as $$
  select public.close_shift((select (public.open_shift(t, k, 50)).id from g), 50 - p_short) $$;
grant execute on function tests.gshort(numeric) to authenticated;
select tests.as_user(955);
set role authenticated;
select tests.gshort(0);
select tests.gshort(6);
select tests.ok(tests.galert('repeat_shortage') = 0, 'عجزين من آخر 10: مفيش «متكرر»');
select tests.gshort(6);
select tests.ok(tests.galert('repeat_shortage') = 1, '3 عجوزات من آخر 10 = «متكرر» حتى لو كل واحد صغير');
reset role;
select tests.as_user(952);
set role authenticated;
select tests.gshort(-20);
reset role;
select tests.ok(tests.galert('overage') = 1, 'زيادة أكتر من 10 بتبان برضه');

-- ---------- شغل بره الوردية ----------
select tests.ok(tests.galert('off_hours') = 0, 'لحد هنا كل البيع جوه ورديات');
select tests.as_user(952);
set role authenticated;
select tests.gsell(20, 1, :'card');
reset role;
select tests.ok(tests.galert('off_hours') = 1, 'بيع بعد آخر وردية = تنبيه');
select tests.as_user(952);
set role authenticated;
select tests.gsell(21, 1, :'card');
select tests.throws_like($$select tests.gsell(22, 1, '{"paid": true, "payment_method": "cash"}')$$, 'shift_required', 'والكاش محتاج وردية');
reset role;
select tests.ok(tests.galert('off_hours') = 1, 'تنبيه واحد لكل فترة، مش لكل طلب');

-- وردية مفتوحة كتير
select tests.as_user(952);
set role authenticated;
create temp table s3 as select (public.open_shift(t, k, 0)).* from g;
reset role;
grant select on s3 to authenticated;
select tests.as_user(951);
set role authenticated;
select public.scan_alerts(t) from g;
reset role;
select tests.ok(tests.galert('shift_open_long') = 0, 'وردية جديدة: مفيش تنبيه');
create temp table closed_at_before as select id, opened_at, closed_at from public.shifts where tenant_id = (select t from g) and closed_at is not null;
update public.shifts set opened_at = opened_at - interval '3 days', closed_at = closed_at - interval '3 days' where id in (select id from closed_at_before);
update public.shifts set opened_at = now() - interval '17 hours' where id = (select id from s3);
select tests.as_user(951);
set role authenticated;
select public.scan_alerts(t) from g;
reset role;
select tests.ok(tests.galert('shift_open_long') = 1, 'مفتوحة من 17 ساعة = تنبيه');

-- ---------- T-9: الطلب المرفوض ----------
select tests.as_user(952);
set role authenticated;
select public.report_rejected(t, jsonb_build_object('id', tests.gid(30), 'truck_id', k, 'client_total', 25, 'plate', 'أ ب ج 1', 'device_id', tests.gid(500), 'device_seq', 1), 'منتج اتشال') from g;
select public.report_rejected(t, jsonb_build_object('id', tests.gid(30), 'truck_id', k, 'client_total', 1), 'تاني') from g;
select tests.ok(tests.cnt('select id from public.rejected_orders') = 0, 'المندوب ما يشوفش المرفوض');
select tests.throws_like($$select public.close_rejected(tests.gid(30), 'x')$$, 'forbidden', 'T-9: المندوب ما يقفلوش');
select tests.throws_like($$delete from public.rejected_orders$$, 'permission denied', 'T-9: ولا يمسحه');
select tests.throws_like($$select public.report_rejected(t, jsonb_build_object('id', tests.gid(31), 'truck_id', k2), 'x') from g$$, 'forbidden', 'مندوب ما يرفعش على عربة تانية');
select tests.throws_like($$select public.report_rejected(t, jsonb_build_object('id', tests.gid(32), 'truck_id', k, 'note', repeat('x', 30000)), 'x') from g$$, 'too_large', 'محتوى ضخم مرفوض');
reset role;
select tests.ok((select (total, reason, by) = (25.00, 'منتج اتشال', '00000000-0000-0000-0000-000000000952'::uuid) and payload ->> 'plate' = 'أ ب ج 1' from public.rejected_orders where id = tests.gid(30)), 'T-9: المرفوض محفوظ بمحتواه وسببه، والتكرار ما غيّروش');
select tests.ok(tests.galert('rejected_order') = 1, 'T-9: وتنبيه للمالك');
select tests.as_user(951);
set role authenticated;
select tests.throws_like($$select public.close_rejected(tests.gid(30), ' ')$$, 'reason_required', 'القفل بملاحظة');
select public.close_rejected(tests.gid(30), 'اتسجل من جديد');
select tests.ok((select closed_by = auth.uid() and closed_at is not null from public.rejected_orders where id = tests.gid(30)), 'T-9: المدير يقفله');
reset role;

-- ---------- فجوات الجهاز ----------
create or replace function tests.gdev(n int, d int, seq bigint) returns public.orders language sql as $$
  select tests.gsell(n, 1, jsonb_build_object('device_id', tests.gid(d), 'device_seq', seq)) $$;
grant execute on function tests.gdev(int, int, bigint) to authenticated;
select tests.as_user(952);
set role authenticated;
-- الجهاز 500: رقم 1 اترفض واترفع، 2 وصل، 3 ناقص، 4 وصل
select tests.gdev(41, 500, 2); select tests.gdev(42, 500, 4);
reset role;
select tests.as_user(951);
set role authenticated;
select public.scan_alerts(t) from g;
reset role;
select tests.ok(tests.galert('device_gap') = 0, 'الرقم الناقص لسه جديد: مفيش تنبيه');
alter table public.orders disable trigger user;
update public.orders set created_at = now() - interval '61 minutes' where id = tests.gid(42);
alter table public.orders enable trigger user;
select tests.as_user(951);
set role authenticated;
select public.scan_alerts(t) from g;
select public.scan_alerts(t) from g;
reset role;
select tests.ok(tests.galert('device_gap') = 1 and (select (data ->> 'from')::int = 3 and (data ->> 'to')::int = 3 from public.alerts where kind = 'device_gap' and tenant_id = (select t from g)), 'رقم 3 ناقص من ساعة = تنبيه واحد، والمرفوض محسوب إنه وصل');
select tests.as_user(952);
set role authenticated;
select tests.gdev(43, 500, 3);
reset role;
select tests.as_user(951);
set role authenticated;
select public.scan_alerts(t) from g;
reset role;
select tests.ok((select resolved_at is not null from public.alerts where kind = 'device_gap' and tenant_id = (select t from g)), 'الناقص وصل: التنبيه اتقفل لوحده');
select tests.ok(tests.galert('new_device') = 0, 'أول جهاز: مفيش تنبيه');
select tests.as_user(952);
set role authenticated;
select tests.gdev(44, 501, 1);
select tests.gdev(45, 501, 2);
select tests.gsell(46, 1, '{"device_id": "95000000-0000-0000-0000-000000000501", "device_seq": -4}');
reset role;
select tests.ok(tests.galert('new_device') = 1, 'جهاز جديد (أو بياناته اتمسحت) = تنبيه واحد');
select tests.ok((select device_seq is null from public.orders where id = tests.gid(46)), 'رقم جهاز غلط بيتتجاهل');

-- ---------- T-12: التكلفة وبيانات العملاء ----------
select tests.as_user(952);
set role authenticated;
select tests.gsell(50, 1, '{"plate": "ص م ت 9", "phone": "0551234567"}');
select tests.throws_like('select cost from public.products', 'permission denied', 'T-12: المندوب ما يقراش التكلفة');
select tests.throws_like('select * from public.products', 'permission denied', 'T-12: ولا بـ *');
select tests.throws_like('select cost_total from public.orders', 'permission denied', 'T-12: ولا تكلفة الطلب');
select tests.throws_like('select unit_cost from public.order_items', 'permission denied', 'T-12: ولا تكلفة الصنف');
select tests.ok(tests.cnt('select cost from public.product_prices') = 0, 'T-12: ولا تاريخ التكلفة');
select tests.throws_like('select phone from public.customers', 'permission denied', 'T-12: ولا جوال العميل');
select tests.throws_like('select phone from public.orders', 'permission denied', 'T-12: ولا جوال الطلب من الجدول');
select tests.throws_like($$select * from public.products_with_cost((select t from g))$$, 'forbidden', 'T-12: ولا من الدالة');
select tests.ok((select cost_total is null from tests.gsell(51, 1)), 'T-12: ولا من رد place_order');
select tests.ok((select cost_total is null from tests.gsell(51, 1)), 'T-12: ولا من رد الطلب المكرر');
select tests.ok((select cost_total is null from tests.gpay(51, 'card')), 'T-12: ولا من رد pay_order');
select tests.ok((select cost_total is null from public.advance_order(tests.gid(51), 'ready')), 'T-12: ولا من رد advance_order');
select tests.ok((select cost_total is null from public.cancel_order(tests.gid(50), 'x', null)), 'T-12: ولا من رد cancel_order');
select tests.gsell(52, 1, '{"plate": "ص م ت 9", "phone": "0551234567"}');
select tests.ok((select x ->> 'phone' is null and x ->> 'phone_hint' = '567' from public.customer_lookup((select t from g), 'صمت9') x), 'المندوب يشوف آخر 3 أرقام بس');
select tests.ok(not exists (select 1 from jsonb_array_elements(public.customers_snapshot((select t from g))) x where x::text like '%0551234567%'), 'ونسخة الجهاز من غير جوالات');
select tests.ok(public.active_phones((select t from g)) = jsonb_build_object(tests.gid(52)::text, '0551234567'), 'الرقم كامل في الطلب الشغال بس');
select tests.ok(tests.cnt('select id from public.customers') > 0, 'المندوب لسه يشوف العملاء من غير جوال');
reset role;
select tests.as_user(953);
set role authenticated;
select tests.ok(tests.cnt('select id from public.customers') = 0, 'T-12: المطبخ ما يقراش العملاء');
select tests.throws_like('select cost from public.products', 'permission denied', 'T-12: المطبخ ما يقراش التكلفة');
select tests.throws_like($$select public.active_phones((select t from g))$$, 'forbidden', 'T-12: المطبخ ما ياخدش الجوالات');
select tests.ok(public.customer_lookup((select t from g), 'صمت9') is null and public.customers_snapshot((select t from g)) = '[]'::jsonb, 'T-12: ولا من دوال البحث');
select tests.ok((select phone is null and cost_total is null from public.advance_order(tests.gid(52), 'preparing')), 'T-12: ولا من رد advance_order');
reset role;
select tests.as_user(951);
set role authenticated;
select tests.ok((select cost = 4 from public.products_with_cost((select t from g)) where id = (select p from g)), 'المدير يقرا التكلفة من الدالة');
select tests.ok((select x ->> 'phone' = '0551234567' from public.customer_lookup((select t from g), 'صمت9') x), 'المدير يشوف الجوال كامل');
select tests.ok(not exists (select 1 from jsonb_array_elements(public.customers_snapshot((select t from g))) x where x::text like '%0551234567%'), 'بس نسخة الجهاز من غير جوالات حتى للمدير');
update public.products set price = 11 where id = (select p from g);
update public.products set price = 10 where id = (select p from g);
select tests.ok((public.profit_report(t, app.business_day(t, now()) - 1, app.business_day(t, now())) ->> 'cost')::numeric > 0, 'التقرير لسه بيحسب التكلفة') from g;
reset role;
select tests.as_user(952);
set role authenticated;
select tests.throws_like($$select public.profit_report(t, current_date, current_date) from g$$, 'forbidden', 'المندوب ما يشوفش الأرباح');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.throws_like($$select public.profit_report((select t from g), current_date, current_date)$$, 'forbidden', 'مالك تاني ما يشوفش أرباح A');
reset role;

-- ---------- مرتجع لطلب اتسلّم ----------
update public.tenants set vat_number = '310000000000003' where slug = 'guard';
select tests.as_user(952);
set role authenticated;
select tests.gsell(60, 2, '{"plate": "REF 9", "parts": [{"method": "cash", "amount": 15}, {"method": "card", "amount": 5}]}');
select tests.gsell(61, 1, :'card');
select public.issue_invoice(tests.gid(60));
select tests.throws_like($$select public.refund_order(tests.gid(60), 'x')$$, 'forbidden', 'المندوب ما يرجّعش');
reset role;
select tests.as_user(951);
set role authenticated;
select tests.throws_like($$select public.refund_order(tests.gid(60), 'العميل اشتكى')$$, 'not_delivered', 'قبل التسليم: الإلغاء مش المرتجع');
select public.advance_order(tests.gid(60), 'ready'); select public.advance_order(tests.gid(60), 'delivered');
select public.advance_order(tests.gid(61), 'ready'); select public.advance_order(tests.gid(61), 'delivered');
create temp table rb as select public.profit_report(t, app.business_day(t, now()), app.business_day(t, now())) r from g;
select tests.throws_like($$select public.refund_order(tests.gid(60), ' ')$$, 'reason_required', 'المرتجع بسبب');
reset role;
grant select on rb to authenticated;
create temp table ex as select tests.gexpected() e;
grant select on ex to authenticated;
select tests.as_user(951);
set role authenticated;
select public.refund_order(tests.gid(60), 'العميل اشتكى');
select public.refund_order(tests.gid(60), 'العميل اشتكى');
select tests.ok((select status = 'delivered' and payment_status::text = 'refunded' and refunded_by = auth.uid() from public.orders where id = tests.gid(60)), 'الطلب فضل متسلّم والفلوس اترجعت');
select tests.ok((select array_agg(method || ':' || amount order by amount) from public.payments where order_id = tests.gid(60) and kind = 'refund') = array['cash:-15.00', 'card:-5.00'], 'مرتين = مرتجع واحد بنفس الطرق');
select tests.ok((select count(*) from public.credit_notes c join public.invoices i on i.id = c.invoice_id where i.order_id = tests.gid(60)) = 1, 'إشعار دائن واحد');
select tests.ok((select total_paid = 0 and orders_count = 1 from public.customers where plate = 'REF9'), 'سجل العميل اتعدّل');
create temp table ra as select public.profit_report(t, app.business_day(t, now()), app.business_day(t, now())) r from g;
select tests.ok((select (a.r ->> 'waste')::numeric - (b.r ->> 'waste')::numeric = 8 and (b.r ->> 'cost')::numeric - (a.r ->> 'cost')::numeric = 8 and (b.r ->> 'revenue')::numeric - (a.r ->> 'revenue')::numeric = 20
  and (b.r ->> 'vat')::numeric - (a.r ->> 'vat')::numeric = round(20 * 15 / 115.0, 2) from ra a, rb b), 'التقرير: الإيراد والضريبة نقصوا، والتكلفة بقت هدر');
reset role;
select tests.ok(tests.gexpected() = (select e - 15 from ex), 'الكاش طلع من الوردية المفتوحة');
select tests.ok(tests.galert('refund') = 1 and exists (select 1 from public.audit_log where entity_id = tests.gid(60)::text and action = 'refund'), 'تنبيه للمالك وسطر في السجل');
update public.tenants set vat_number = null where slug = 'guard';

-- من غير وردية: مرتجع الكاش مرفوض، والشبكة عادي
select tests.as_user(952);
set role authenticated;
select tests.gsell(62, 1, :'cash'); select public.advance_order(tests.gid(62), 'ready'); select public.advance_order(tests.gid(62), 'delivered');
select tests.gsell(63, 1, :'cash');
select tests.gsell(64, 1, :'card');
select public.close_shift((select id from s3), 0);
reset role;
select tests.as_user(951);
set role authenticated;
select tests.throws_like($$select public.refund_order(tests.gid(62), 'x')$$, 'shift_required', 'مرتجع كاش من غير وردية مرفوض');
select tests.throws_like($$select public.cancel_order(tests.gid(63), 'x', true)$$, 'shift_required', 'وإلغاء بمرتجع كاش زيه');
select tests.throws_like($$select public.change_payment_method(tests.gid(63), 'card', null, 'x')$$, 'shift_required', 'وتصحيح من كاش زيه');
select tests.throws_like($$select public.change_payment_method(tests.gid(64), 'cash', null, 'x')$$, 'shift_required', 'وتصحيح لكاش زيه');
select public.refund_order(tests.gid(61), 'x');
select public.cancel_order(tests.gid(63), 'العميل دفع ومشي', false);
reset role;

-- ---------- التنبيهات: مين يشوف ومين يقفل ----------
select tests.as_user(952);
set role authenticated;
select tests.ok(tests.cnt('select id from public.alerts') = 0, 'المندوب ما يشوفش التنبيهات');
select tests.throws_like($$select public.see_alerts((select t from g), null)$$, 'forbidden', 'المندوب ما يقفلش تنبيه');
reset role;
select tests.as_user(951);
set role authenticated;
select tests.ok(tests.cnt('select id from public.alerts') > 0, 'الأدمن يشوف التنبيهات');
select tests.throws_like($$select public.see_alerts((select t from g), null)$$, 'forbidden', 'الأدمن ما يخبّيش تنبيه عن المالك');
select tests.throws_like($$update public.alerts set seen_at = now()$$, 'permission denied', 'ولا بـ update مباشر');
select tests.throws_like($$delete from public.alerts$$, 'permission denied', 'ولا يمسح');
select tests.throws_like($$insert into public.alerts (tenant_id, kind, severity, key) select t, 'x', 'warn', 'x' from g$$, 'permission denied', 'ولا يضيف');
reset role;
select tests.as_user(950);
set role authenticated;
select public.see_alerts(t, array[(select id from public.alerts where kind = 'refund' limit 1)]) from g;
select tests.ok(tests.cnt('select id from public.alerts where seen_at is not null and seen_by = auth.uid()') = 1, 'المالك يعلّم تنبيه إنه شافه');
select public.see_alerts(t, null) from g;
select tests.ok(tests.cnt('select id from public.alerts where seen_at is null') = 0, 'أو كلهم');
reset role;

select set_config('request.jwt.claims', '', false);
set role anon;
select tests.throws('select * from public.alerts', 'الزائر ما يقراش التنبيهات');
select tests.throws('select * from public.cash_movements', 'ولا حركة الدرج');
select tests.throws($$select public.add_cash_movement(gen_random_uuid(), 'in', 1, null, 'x')$$, 'ولا ينادّي الدوال');
select tests.throws($$select public.report_rejected(gen_random_uuid(), '{}', 'x')$$, 'ولا يرفع مرفوض');
reset role;
-- مفيش دالة جديدة مفتوحة للزائر، ولا دالة داخلية مفتوحة للموظف
select tests.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('add_cash_movement', 'void_cash_movement', 'record_handover', 'refund_order', 'report_rejected', 'close_rejected',
  'set_alert_rules', 'scan_alerts', 'see_alerts', 'products_with_cost', 'active_phones') and has_function_privilege('anon', p.oid, 'execute')), 'الدوال الجديدة مقفولة على الزائر');
select tests.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('raise_alert', 'scan', 'write_movement', 'write_refund', 'cash_shift', 'mask_order', 'alert_rules_of', 'alert_from_audit',
  'cash_movements_immutable', 'expense_guard') and has_function_privilege('authenticated', p.oid, 'execute')), 'الدوال الداخلية مقفولة على الموظف');

-- لوحة المطوّر: المبيعات من الدفتر (المرتجع بيتخصم)
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
create temp table pl as select public.platform_stats(30) s, public.platform_tenant((select t from g)) t, (select x from jsonb_array_elements(public.platform_tenants()) x where x ->> 'slug' = 'guard') x;
select tests.ok((select (x ->> 'sales')::numeric = (select sum(amount) from public.payments where tenant_id = (select t from g)) from pl), 'مبيعات العربة في اللوحة = الدفتر');
select tests.ok((select (t -> 'totals' ->> 'sales')::numeric = (select sum(amount) from public.payments where tenant_id = (select t from g)) from pl), 'وشاشة العربة = الدفتر');
select tests.ok((select (s ->> 'gmv')::numeric = (select sum(amount) from public.payments) from pl), 'وإجمالي المنصة = الدفتر');
select tests.ok((select (s ->> 'gmv')::numeric = (select sum((d ->> 'gmv')::numeric) from jsonb_array_elements(s -> 'series') d) from pl), 'وإجمالي المنصة = مجموع الأيام');
select set_config('request.jwt.claims', '', false);

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');
-- الثوابت بتمسك كاش من غير وردية ومن غير علامة
begin;
delete from public.audit_log where entity_id = tests.gid(2)::text and action = 'no_shift';
select tests.ok(exists (select 1 from tests.check_invariants() where rule = 'I-13'), 'I-13 بيمسك كاش من غير وردية');
rollback;

-- مسح العميل كله لسه شغال
begin;
delete from public.tenants where slug = 'guard';
select tests.ok(not exists (select 1 from public.cash_movements where tenant_id = (select t from g)), 'مسح العميل مسح حركة الدرج');
rollback;

\o
\echo ALL SHIFT CONTROL TESTS PASSED
