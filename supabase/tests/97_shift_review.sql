-- =====================================================================
-- المرحلة 2: الثغرات اللي طلعت من المراجعة المستقلة لملف الوردية
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000096' || g)::uuid, 'r' || g || '@test' from generate_series(0, 2) g;
select tests.login('00000000-0000-0000-0000-000000000960');
set role authenticated;
select public.create_tenant('عربة المراجعة', 'review', 'coffee', 'المالك');
reset role;
drop table if exists g;
create temp table g as
select t.id t, (select id from public.trucks where tenant_id = t.id) k, null::uuid k2, gen_random_uuid() p, gen_random_uuid() bank from public.tenants t where slug = 'review';
grant select on g to authenticated, service_role;
insert into public.products (id, tenant_id, name, price, cost) select p, t, 'قهوة', 100, 4 from g;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-000000000961'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from g union all
select t, '00000000-0000-0000-0000-000000000962'::uuid, 'مندوب', 'runner', k from g;
create or replace function tests.gid(n int) returns uuid language sql immutable as $$ select ('96000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
\set cash '{"paid": true, "payment_method": "cash"}'

-- طلب «بعدين» قبض فلوسه وسابه من غير ما يجهّزه
select tests.as_user(962);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.gsell(1, 2);
select public.close_shift(tests.gshift(), 0, null);
reset role;
select tests.ok(tests.galert('unpaid_at_close', '200') = 1, 'تقفيل وفيه طلب ما اندفعش (حتى لو لسه ما اتجهزش): تنبيه بالمبلغ');

-- مصروف المندوب من الدرج فوق الحد
select tests.as_user(962);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.gsell(2, 5, :'cash');
select public.add_cash_movement(tests.gshift(), 'expense', 60, 'gas', 'غاز');
select tests.ok(tests.galert('big_expense') = 0, 'مصروف تحت الحد: مفيش تنبيه');
select public.add_cash_movement(tests.gshift(), 'expense', 60, 'gas', 'غاز');
select tests.ok(tests.galert('big_expense', '120') = 1, 'مصروفين صغيرين عدّوا الحد مع بعض: تنبيه بالمجموع');
reset role;

-- الأدمن سجّل إنه استلم كاش من غير ما حد يأكد، وتراجع عن حركة
select tests.as_user(961);
set role authenticated;
select public.add_cash_movement(tests.gshift(), 'handover', 300, null, null);
select tests.ok(tests.galert('admin_handover', '300') = 1, 'الأدمن استلم كاش: المالك يعرف');
select public.void_cash_movement((select id from public.cash_movements where shift_id = tests.gshift() and kind = 'handover'), 'غلط');
select tests.ok(tests.galert('movement_void', '300') = 1, 'الأدمن تراجع عن حركة: المالك يعرف');
reset role;
select tests.as_user(960);
set role authenticated;
select public.add_cash_movement(tests.gshift(), 'handover', 80, null, null);
select tests.ok(tests.galert('admin_handover') = 1, 'المالك نفسه استلم: من غير تنبيه');
select public.set_alert_rules((select t from g), '{"expense_limit": 1000}');
reset role;
select tests.as_user(962);
set role authenticated;
select public.add_cash_movement(tests.gshift(), 'expense', 50, 'gas', 'غاز');
select tests.ok(tests.galert('big_expense') = 1, 'المالك رفع حد المصروف');
select public.close_shift(tests.gshift(), 250, null);

-- ورديات فاضية ما تغطّيش على العجز المتكرر
do $$ declare i int; s uuid;
begin
  for i in 1..3 loop
    s := (public.open_shift((select t from g), (select k from g), 10)).id;
    perform public.close_shift(s, 5, null);
    for j in 1..5 loop s := (public.open_shift((select t from g), (select k from g), 5)).id; perform public.close_shift(s, 5, null); end loop;
  end loop;
end $$;
reset role;
select tests.ok(tests.galert('repeat_shortage') > 0, 'عجز متكرر وبينه ورديات فاضية: لسه بيتمسك');

-- المندوب ما يجمعش جوالات العملاء بطلبات وهمية على لوحاتهم
insert into public.customers (tenant_id, plate, phone) select t, 'ابج1234', '0557654321' from g;
select tests.as_user(962);
set role authenticated;
select tests.gsell(3, 1, '{"plate": "ابج1234"}');
select tests.ok(public.active_phones((select t from g)) = '{}'::jsonb, 'جوال العميل المتسجل قبل كده ما يطلعش للمندوب');
select tests.gsell(4, 1, '{"plate": "دهو55", "phone": "0551112223"}');
select tests.ok(public.active_phones((select t from g)) ->> tests.gid(4)::text = '0551112223', 'والرقم اللي اتكتب في الطلب نفسه بيطلع');
reset role;
select tests.as_user(960);
set role authenticated;
select tests.ok(public.active_phones((select t from g)) ->> tests.gid(3)::text = '0557654321', 'والمدير يشوفه');
reset role;
select set_config('request.jwt.claims', '', false);
select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');
\o
\echo ALL SHIFT REVIEW TESTS PASSED
