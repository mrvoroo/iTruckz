-- =====================================================================
-- المرحلة 5 (الجولة 2): الفاتورة التلقائية، رمز الإيصال، التسجيل، وتنبيه المطوّر
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000098a' || g)::uuid, 'au' || g || '@test' from generate_series(0, 2) g;
select tests.login('00000000-0000-0000-0000-0000000098a0');
set role authenticated;
select public.create_tenant('عربة تلقائي', 'auto', 'coffee', 'المالك');
reset role;
create temp table a as select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() p from public.tenants t where slug = 'auto';
insert into public.products (id, tenant_id, name, price, cost) select p, t, 'كرك', 23, 5 from a;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-0000000098a1'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from a union all
select t, '00000000-0000-0000-0000-0000000098a2'::uuid, 'مندوب', 'runner', k from a;
grant select on a to authenticated, service_role;
create or replace function tests.aid(n int) returns uuid language sql immutable as $$ select ('98a00000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function tests.asell(n int, x jsonb default '{"paid": true, "payment_method": "cash"}') returns void language plpgsql as $$
begin
  perform public.place_order(t, jsonb_build_object('id', tests.aid(n), 'truck_id', k, 'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', 1))) || x) from a;
end $$;
create or replace function tests.ainv(n int) returns public.invoices language sql security definer as $$ select i from public.invoices i where i.order_id = tests.aid(n) $$;
grant execute on all functions in schema tests to authenticated, service_role;

-- ---------- 1) الفاتورة التلقائية ----------
select tests.login('00000000-0000-0000-0000-0000000098a2');
set role authenticated;
select public.open_shift(t, k, 0) from a;
select tests.asell(1);
select tests.ok((tests.ainv(1)).id is null, 'غير مسجلة: زي الأول، من غير فاتورة تلقائية');
reset role;
update public.tenants set vat_number = '300000000000003' where slug = 'auto';
set role authenticated;
select tests.asell(2);
select tests.ok((tests.ainv(2)).number = 1 and (tests.ainv(2)).total = 23 and (tests.ainv(2)).vat = 3 and (tests.ainv(2)).qr_tlv is not null, 'بيع مدفوع بحساب المندوب: فاتورته طلعت بضريبتها');
select tests.ok((public.issue_invoice(tests.aid(2))).id = (tests.ainv(2)).id, 'الزرار بيرجّع نفس الفاتورة');
select tests.asell(3, '{}');
select tests.ok((tests.ainv(3)).id is null, 'لسه ما اتدفعش: من غير فاتورة');
select public.pay_order(tests.aid(3), '[{"method": "card"}]');
select tests.ok((tests.ainv(3)).number = 2 and (tests.ainv(3)).issued_at = (select paid_at from public.orders where id = tests.aid(3)), 'اتدفع بعدين: فاتورته طلعت بوقت الدفع');
select tests.throws_like($$select app.write_invoice(tests.aid(1))$$, 'permission denied', 'المنطق الداخلي مقفول على المستخدمين');
reset role;

-- اتدفع واترجع في نفس العملية: لا فاتورة ولا إشعار
select tests.login('00000000-0000-0000-0000-0000000098a0');
begin;
set local role authenticated;
select tests.asell(4);
select public.cancel_order(tests.aid(4), 'غلطة', true);
commit;
select tests.ok((tests.ainv(4)).id is null and not exists (select 1 from public.credit_notes c join a on c.tenant_id = a.t), 'اتلغى قبل ما العملية تخلص: مفيش فاتورة');
-- إلغاء بعد الفاتورة: إشعار دائن لوحده
set role authenticated;
select public.cancel_order(tests.aid(2), 'العميل ألغى', true);
reset role;
select tests.ok(exists (select 1 from public.credit_notes c where c.invoice_id = (tests.ainv(2)).id and c.total = 23), 'إلغاء بيع مدفوع: إشعار دائن لوحده');

-- بيانات غلط ما بتوقّعش البيع (80 إيموجي أطول من 255 بايت. القيد متشال هنا لأن قاعدة الاختبار ممكن تعدّ بالبايت)
alter table public.tenants drop constraint tenants_name_check;
update public.tenants set name = repeat('😀', 80) where slug = 'auto';
set role authenticated;
select tests.asell(5);
reset role;
update public.tenants set name = 'عربة تلقائي' where slug = 'auto';
alter table public.tenants add constraint tenants_name_check check (length(trim(name)) between 2 and 80);
select tests.ok((select payment_status from public.orders where id = tests.aid(5)) = 'paid' and (tests.ainv(5)).id is null
  and exists (select 1 from public.audit_log where entity = 'einvoice' and action = 'invoice_failed' and entity_id = tests.aid(5)::text), 'اسم أطول من الرمز: البيع تم والمشكلة متسجلة');
set role authenticated;
select tests.ok((public.issue_invoice(tests.aid(5))).number = 3, 'وبعد التصليح الزرار بيطلّعها، والأرقام من غير فجوة');
reset role;

-- خطأ من الداتابيز نفسها (عدّاد راجع لورا بعد استرجاع نسخة): البيع بيتم برضه
update public.invoice_counters set last_number = 0 where tenant_id = (select t from a);
set role authenticated;
select tests.asell(8);
reset role;
update public.invoice_counters set last_number = 3 where tenant_id = (select t from a);
select tests.ok((select payment_status from public.orders where id = tests.aid(8)) = 'paid' and exists (select 1 from public.audit_log where action = 'invoice_failed' and entity_id = tests.aid(8)::text and data ->> 'code' = '23505'), 'خطأ غير متوقع في الفاتورة ما بيوقّعش البيع');

-- ---------- 2) التسجيل ----------
do $$
declare u text; q text;
begin
  foreach u in array array['8a0', '8a1', '8a2'] loop
    perform tests.login(('00000000-0000-0000-0000-000000009' || u)::uuid);
    set local role authenticated;
    foreach q in array array['select public.einvoice_begin(t, t, ''{}'') from a', 'select public.einvoice_finish(t, t, t, '''', '''') from a', 'select public.einvoice_receipt(t) from a'] loop
      perform tests.throws_like(q, 'permission denied', u || ': ' || left(q, 40));
    end loop;
    perform tests.throws_like('select public.platform_einvoice()', 'forbidden', u || ': تنبيه المطوّر مش ليه');
    reset role;
  end loop;
end $$;
set role anon;
select tests.throws('select public.platform_einvoice()', 'الزائر ما يشوفش التنبيه');
select tests.throws('select public.einvoice_receipt(gen_random_uuid())', 'الزائر ما ينادِيش رمز الإيصال');
reset role;
select set_config('request.jwt.claims', '{}', false);
set role service_role;
select tests.throws_like($$select public.einvoice_begin(t, '00000000-0000-0000-0000-0000000098a1', tests.link_json('sandbox')) from a$$, 'forbidden', 'المدير ما يربطش');
select tests.throws_like($$select public.einvoice_begin(t, '00000000-0000-0000-0000-000000000950', tests.link_json('sandbox')) from a$$, 'forbidden', 'مالك عربة تانية ما يربطش');
create temp table b as select public.einvoice_begin(t, '00000000-0000-0000-0000-0000000098a0', tests.link_json('sandbox')) j from a;
select tests.ok(j ->> 'vatNumber' = '300000000000003' and j -> 'seller' ->> 'buildingNo' = '1234' and j -> 'seller' ->> 'name' = 'عربة تلقائي', 'بيانات طلب الشهادة من السيرفر') from b;
select tests.ok(public.einvoice_begin(t, '00000000-0000-0000-0000-0000000098a0', tests.link_json('sandbox') || '{"street": "شارع تاني"}') ->> 'unitId' = b.j ->> 'unitId', 'محاولة تانية بعد فشل: نفس الوحدة، والعنوان اتصلح') from a, b;
select tests.throws_like($$select public.einvoice_finish(t, '00000000-0000-0000-0000-0000000098a0', (j ->> 'unitId')::uuid, '311111111111113', 'v1.aa.bb.cc') from a, b$$, 'einvoice_vat_changed', 'الرقم الضريبي اتغير في النص: مرفوض');
select tests.throws_like($$select public.einvoice_finish(t, '00000000-0000-0000-0000-0000000098a1', (j ->> 'unitId')::uuid, '300000000000003', 'v1.aa.bb.cc') from a, b$$, 'forbidden', 'المدير ما يكمّلش الربط');
select tests.throws_like($$select public.einvoice_finish(t, '00000000-0000-0000-0000-0000000098a0', gen_random_uuid(), '300000000000003', 'v1.aa.bb.cc') from a$$, 'einvoice_unit_changed', 'وحدة تانية مرفوضة');
select tests.ok(public.einvoice_credentials(t) ->> 'sealed' is null and public.einvoice_credentials(t) ->> 'state' is distinct from 'active', 'أي فشل: ولا مفتاح اتخزن ولا ربط اتفعّل') from a;
select public.einvoice_finish(t, '00000000-0000-0000-0000-0000000098a0', (j ->> 'unitId')::uuid, '300000000000003', 'v1.aa.bb.cc') from a, b;
select tests.throws_like($$select public.einvoice_begin(t, '00000000-0000-0000-0000-0000000098a0', tests.link_json('sandbox')) from a$$, 'einvoice_already_linked', 'مربوطة: ما تتربطش تاني من فوق اللي شغال');
select tests.throws_like($$select public.einvoice_finish(t, '00000000-0000-0000-0000-0000000098a0', (j ->> 'unitId')::uuid, '300000000000003', 'v1.aa.bb.dd') from a, b$$, 'einvoice_already_linked', 'ضغطتين مع بعض: الأولى بس اللي تتسجل');
reset role;
select tests.ok((select count(*) from public.audit_log, a where tenant_id = t and entity = 'einvoice' and action in ('link_start', 'linked') and actor = '00000000-0000-0000-0000-0000000098a0') = 3, 'مين ربط وإمتى متسجل');

-- ---------- 3) رمز الإيصال ----------
select tests.login('00000000-0000-0000-0000-0000000098a2');
set role authenticated;
select tests.asell(6);
reset role;
create temp table ai as select (tests.ainv(6)).id linked, (tests.ainv(3)).id old;
grant select on ai to service_role;
set role service_role;
select tests.ok(public.einvoice_receipt(linked) = '{"state": "pending"}' and public.einvoice_receipt(old) = '{"state": "none"}', 'لسه بيتختم: مستني · فاتورة قبل الربط: الرمز القديم') from ai;
reset role;
-- شغل تاني في الطابور من ملفات قبل كده يستنى، عشان ناخد شغلانتنا إحنا
update public.einvoice_queue q set next_attempt_at = now() + interval '1 hour' from a where q.tenant_id <> a.t and q.status in ('queued', 'sealed');
set role service_role;
create temp table aj as select public.einvoice_next() j;
select tests.ok(public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'auto6')), 'الختم') from aj;
select tests.ok(public.einvoice_receipt(linked) = '{"state": "ready", "qr": "cXI="}', 'اتختم: الإيصال بيعرض الرمز الجديد حتى قبل ما يتبعت') from ai;
reset role;

-- خصم المرحلة 4: الفاتورة بالصافي، وبنود المستند = الإجمالي
select tests.login('00000000-0000-0000-0000-0000000098a0');
set role authenticated;
select tests.asell(7, '{"paid": true, "payment_method": "cash", "discount": {"kind": "percent", "value": 10, "reason": "عميل دايم"}}');
select tests.asell(10, '{"discount": {"kind": "amount", "value": 1.35, "reason": "تأخير"}}');
select public.pay_order(tests.aid(10), '[{"method": "cash", "amount": 10}, {"method": "card", "amount": 11.65}]');
reset role;
select tests.ok((tests.ainv(7)).total = 20.70 and (tests.ainv(7)).vat = round(20.70 * 15 / 115, 2) and (tests.ainv(10)).total = 21.65, 'الفاتورة التلقائية بالمبلغ بعد الخصم');
select tests.ok(bool_and((x.p ->> 'total')::numeric = i.total and (x.p ->> 'net')::numeric + (x.p ->> 'vat')::numeric = i.total
    and (select sum((l ->> 'net')::numeric) from jsonb_array_elements(x.p -> 'lines') l) = (x.p ->> 'net')::numeric) and count(*) = 2, 'مستند الهيئة مطابق مع الخصم')
from public.invoices i join public.einvoice_queue q on q.invoice_id = i.id cross join lateral (select app.einvoice_payload(q.id) p) x where i.order_id in (tests.aid(7), tests.aid(10));
select tests.ok((select app.einvoice_payload(q.id) ->> 'paymentMeans' from public.einvoice_queue q where q.invoice_id = (tests.ainv(10)).id) = '1', 'دفع مقسوم: أكتر من طريقة');

-- ---------- 4) تنبيه المطوّر ----------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000098a9', 'boss98@test');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000098a9');
create or replace function tests.late() returns jsonb language sql as $$ select (select x from jsonb_array_elements(public.platform_einvoice()) x where x ->> 'id' = (select t::text from a)) $$;
grant execute on function tests.late() to authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000098a9", "aal": "aal2"}', false);
set role authenticated;
select tests.ok(tests.late() is null, 'فاتورة جديدة: مفيش تنبيه');
reset role;
alter table public.einvoice_queue disable trigger user;
update public.einvoice_queue q set due_at = now() + interval '4 hours 5 minutes' from a where q.tenant_id = a.t;
alter table public.einvoice_queue enable trigger user;
set role authenticated;
select tests.ok(tests.late() is null, 'أقل من 20 ساعة: مفيش تنبيه');
reset role;
alter table public.einvoice_queue disable trigger user;
update public.einvoice_queue q set due_at = now() + interval '3 hours 55 minutes' from a where q.tenant_id = a.t;
alter table public.einvoice_queue enable trigger user;
set role authenticated;
select tests.ok(tests.late() @> '{"late": 3, "problem": 0, "name": "عربة تلقائي", "environment": "sandbox"}', 'عدّت 20 ساعة: التنبيه ظهر');
reset role;
set role service_role;
select public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'rejected', 400, 'BR-X') from aj;
reset role;
set role authenticated;
select tests.ok(tests.late() @> '{"late": 2, "problem": 1, "error": "BR-X"}', 'المرفوضة: ظاهرة بسببها');
reset role;
alter table public.orders disable trigger orders_auto_invoice_insert;
select tests.login('00000000-0000-0000-0000-0000000098a2');
set role authenticated;
select tests.asell(9);
reset role;
alter table public.orders enable trigger orders_auto_invoice_insert;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000098a9", "aal": "aal2"}', false);
set role authenticated;
select tests.ok(tests.late() @> '{"uninvoiced": 1}', 'بيع من غير فاتورة خالص: ظاهر للمطوّر');
reset role;

-- ---------- 5) من التجربة للتشغيل ----------
select set_config('request.jwt.claims', '{}', false);
set role service_role;
create temp table pb as select public.einvoice_begin(t, '00000000-0000-0000-0000-0000000098a0', tests.link_json('production')) j from a;
select tests.ok(pb.j ->> 'unitId' <> b.j ->> 'unitId' and pb.j ->> 'environment' = 'production', 'مربوطة تجربة: تتنقل للتشغيل بوحدة جديدة') from pb, b;
select public.einvoice_finish(t, '00000000-0000-0000-0000-0000000098a0', (j ->> 'unitId')::uuid, '300000000000003', 'v1.aa.bb.cc') from a, pb;
select tests.throws_like($$select public.einvoice_begin(t, '00000000-0000-0000-0000-0000000098a0', tests.link_json('sandbox')) from a$$, 'einvoice_already_linked', 'التشغيل ما يرجعش تجربة من الشاشة');
reset role;

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');
\o
\echo ALL EINVOICE AUTO TESTS PASSED
