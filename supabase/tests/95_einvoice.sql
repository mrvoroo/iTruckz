-- =====================================================================
-- المرحلة 5: طابور «فاتورة». العزل، القفل الافتراضي، السلسلة، والإعادة.
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000095' || g)::uuid, 'e' || g || '@test' from generate_series(0, 3) g;
select tests.login('00000000-0000-0000-0000-000000000950');
set role authenticated;
select public.create_tenant('عربة الفاتورة', 'einv', 'coffee', 'المالك');
reset role;
select tests.login('00000000-0000-0000-0000-000000000951');
set role authenticated;
select public.create_tenant('عربة تانية', 'einv-b', 'coffee', 'المالك ب');
reset role;
create temp table e as
select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() p1, gen_random_uuid() p2,
  (select id from public.tenants where slug = 'einv-b') t2 from public.tenants t where slug = 'einv';
insert into public.products (id, tenant_id, name, price, cost) select p1, t, 'كرك', 3.33, 1 from e union all select p2, t, 'برجر', 23, 9 from e;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-000000000952'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from e union all
select t, '00000000-0000-0000-0000-000000000953'::uuid, 'مندوب', 'runner', k from e;
create temp table job (j jsonb);
grant select on e to authenticated, service_role;
grant all on job to service_role;

create or replace function tests.eoid(n int) returns uuid language sql immutable as $$ select ('95000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
-- بيع مدفوع وفاتورته بحساب المالك (n كرك + برجر)
create or replace function tests.einv_sale(n int, qty int) returns uuid language plpgsql as $$
declare i public.invoices;
begin
  perform public.place_order(t, jsonb_build_object('id', tests.eoid(n), 'truck_id', k, 'paid', true, 'payment_method', 'cash', 'items',
    jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', qty), jsonb_build_object('product_id', p2, 'qty', 1)))) from e;
  select * into i from public.issue_invoice(tests.eoid(n));
  return i.id;
end $$;
create or replace function tests.fake_doc(j jsonb, seed text) returns jsonb language sql as $$
  select jsonb_build_object('uuid', gen_random_uuid(), 'icv', j ->> 'icv', 'pih', j ->> 'pih', 'hash', encode(sha256(convert_to(seed, 'UTF8')), 'base64'), 'xml', '<x>' || seed || '</x>', 'qr', 'cXI=') $$;
create or replace function tests.link_json(env text) returns jsonb language sql as $$
  select jsonb_build_object('environment', env, 'seller_id', '1010010000', 'street', 'طريق الملك فهد', 'building_no', '1234', 'district', 'العليا', 'city', 'الرياض', 'postal_code', '12345') $$;
create or replace function tests.q(n int) returns public.einvoice_queue language sql security definer as $$
  select q from public.einvoice_queue q join public.invoices i on i.id = q.invoice_id where i.order_id = tests.eoid(n) and q.status <> 'replaced' $$;
create or replace function tests.qn() returns bigint language sql security definer as $$ select count(*) from public.einvoice_queue $$;
grant execute on all functions in schema tests to authenticated, service_role;

-- ---------- 1) مقفول افتراضياً ----------
select tests.login('00000000-0000-0000-0000-000000000950');
set role authenticated;
select public.open_shift(t, k, 0) from e;
select tests.einv_sale(1, 1);
select tests.ok(tests.qn() = 0, 'عربة مش مسجلة: ولا صف في الطابور');
select tests.ok(public.einvoice_status(t) = '{"linked": false}', 'مش مربوطة') from e;
reset role;
update public.tenants set vat_number = '300000000000003' where slug = 'einv';
select tests.login('00000000-0000-0000-0000-000000000950');
set role authenticated;
select tests.einv_sale(2, 1);
select tests.ok(tests.qn() = 0, 'مسجلة ومش مربوطة: ولا صف في الطابور');
reset role;
set role service_role;
select tests.ok(public.einvoice_next() is null, 'ما فيش شغل يتبعت');
reset role;

-- ---------- 2) الصلاحيات: ولا حد غير السيرفر ----------
do $$
declare r text; q text;
begin
  foreach r in array array['00000000-0000-0000-0000-000000000950', '00000000-0000-0000-0000-000000000952', '00000000-0000-0000-0000-000000000953'] loop
    perform tests.login(r::uuid);
    set local role authenticated;
    foreach q in array array['select * from public.einvoice_keys', 'select * from public.einvoice_queue', 'select * from public.einvoice_links',
      'update public.einvoice_links set last_icv = 0', 'delete from public.einvoice_queue', 'insert into public.einvoice_keys (tenant_id, unit_id, sealed) select t, t, ''v1.a.b.c'' from e',
      'select public.einvoice_next()', 'select public.einvoice_credentials(t) from e', 'select public.einvoice_save_link(t, tests.link_json(''production'')) from e',
      'select public.einvoice_save_keys(t, t, ''v1.a.b.c'') from e', 'select public.einvoice_set_state(t, ''active'') from e',
      'select public.einvoice_seal(t, t, ''{}'') from e', 'select public.einvoice_result(t, t, ''reported'') from e', 'select public.einvoice_reissue(t) from e',
      'select app.einvoice_payload(t) from e'] loop
      perform tests.throws_like(q, 'permission denied', right(r, 3) || ': ' || left(q, 50));
    end loop;
    reset role;
  end loop;
end $$;
set role anon;
select tests.throws('select * from public.einvoice_keys', 'الزائر ما يقراش المفاتيح');
select tests.throws('select public.einvoice_next()', 'الزائر ما ياخدش من الطابور');
select tests.throws('select public.einvoice_status(gen_random_uuid())', 'الزائر ما يشوفش الحالة');
reset role;
set role service_role;
select tests.throws_like('select * from public.einvoice_keys', 'permission denied', 'حتى السيرفر: من الدالة بس');
reset role;
select tests.login('00000000-0000-0000-0000-000000000951');
set role authenticated;
select tests.throws_like('select public.einvoice_status(t) from e', 'forbidden', 'مالك تاني ما يشوفش حالة العربة');
reset role;
select tests.login('00000000-0000-0000-0000-000000000953');
set role authenticated;
select tests.throws_like('select public.einvoice_status(t) from e', 'forbidden', 'المندوب ما يشوفش الحالة');
reset role;
select set_config('request.jwt.claims', '{}', false);

-- ---------- 3) الربط ----------
set role service_role;
select tests.throws($$select public.einvoice_save_link(t, tests.link_json('sandbox') || '{"building_no": "12"}') from e$$, 'رقم مبنى مش 4 أرقام مرفوض (BR-KSA-37)');
select tests.throws($$select public.einvoice_save_link(t, tests.link_json('sandbox') || '{"postal_code": "123"}') from e$$, 'رمز بريدي مش 5 أرقام مرفوض (BR-KSA-66)');
select tests.throws($$select public.einvoice_save_link(t, tests.link_json('sandbox') || jsonb_build_object('street', E'\t')) from e$$, 'عنوان فاضي مرفوض');
select tests.throws($$select public.einvoice_save_link(t, tests.link_json('live')) from e$$, 'بيئة مش معروفة مرفوضة');
select public.einvoice_save_link(t, tests.link_json('sandbox')) from e;
select tests.throws_like($$select public.einvoice_set_state(t, 'active') from e$$, 'einvoice_keys_missing', 'من غير مفاتيح ما يتفعّلش');
select tests.throws($$select public.einvoice_save_keys(t, (public.einvoice_credentials(t) ->> 'unitId')::uuid, '-----BEGIN EC PRIVATE KEY-----') from e$$, 'مفتاح مش مشفّر مرفوض');
select tests.throws_like($$select public.einvoice_save_keys(t, gen_random_uuid(), 'v1.aa.bb.cc') from e$$, 'einvoice_unit_changed', 'مفتاح وحدة تانية مرفوض');
select public.einvoice_save_keys(t, (public.einvoice_credentials(t) ->> 'unitId')::uuid, 'v1.aa.bb.cc') from e;
select public.einvoice_set_state(t, 'active') from e;
select public.einvoice_save_link(t2, tests.link_json('sandbox')) from e;
select public.einvoice_save_keys(t2, (public.einvoice_credentials(t2) ->> 'unitId')::uuid, 'v1.aa.bb.cc') from e;
select tests.throws_like($$select public.einvoice_set_state(t2, 'active') from e$$, 'vat_number_missing', 'عربة من غير رقم ضريبي ما تتفعّلش');
reset role;

-- الرقم الضريبي مربوط بالشهادة
select tests.login('00000000-0000-0000-0000-000000000950');
set role authenticated;
select tests.throws_like($$update public.tenants set vat_number = null where slug = 'einv'$$, 'vat_number_linked', 'المالك ما يمسحش الرقم والربط شغال');
select tests.throws_like($$update public.tenants set vat_number = '311111111111113' where slug = 'einv'$$, 'vat_number_linked', 'ولا يغيّره');
update public.tenants set name = 'عربة الفاتورة' where slug = 'einv';
reset role;
-- طلب مجاني: ما فيش ضريبة تتبلّغ
insert into public.products (id, tenant_id, name, price, cost) select '95100000-0000-0000-0000-000000000001', t, 'مجاني', 0, 0 from e;
set role authenticated;
select public.place_order(t, jsonb_build_object('id', tests.eoid(20), 'truck_id', k, 'paid', true, 'payment_method', 'cash', 'items', jsonb_build_array(jsonb_build_object('product_id', '95100000-0000-0000-0000-000000000001', 'qty', 1)))) from e;
select public.issue_invoice(tests.eoid(20));
select tests.ok(tests.qn() = 0, 'فاتورة بصفر ما تدخلش الطابور');
reset role;

-- ---------- 4) الختم بالترتيب ----------
select tests.login('00000000-0000-0000-0000-000000000950');
set role authenticated;
select tests.einv_sale(3, 3), tests.einv_sale(4, 1), tests.einv_sale(5, 7);
reset role;
select tests.ok(tests.qn() = 3 and (tests.q(3)).due_at = (select issued_at + interval '24 hours' from public.invoices where order_id = tests.eoid(3)), 'المربوطة: كل فاتورة صف، ومهلتها 24 ساعة');
set role service_role;
insert into job select public.einvoice_next();
select tests.ok(j ->> 'icv' = '1' and j ->> 'pih' like 'NWZlY2Vi%' and j -> 'payload' ->> 'number' = '4', 'أول واحدة: رقم 1 والـ PIH الثابت') from job;
select tests.ok(public.einvoice_next() is null, 'التانية تستنى الأولى تتختم');
select tests.ok(not public.einvoice_seal((j ->> 'id')::uuid, gen_random_uuid(), tests.fake_doc(j, 'a')), 'ختم بقفل غلط مرفوض') from job;
select tests.ok(not public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'a') || '{"icv": "2"}'), 'رقم مش في الدور مرفوض') from job;
update job set j = public.einvoice_next();
select tests.ok(j ->> 'icv' = '1', 'الختم المرفوض بيسيب القفل على طول') from job;
select tests.ok(not public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'a') || '{"pih": "x"}'), 'PIH غلط مرفوض') from job;
update job set j = public.einvoice_next();
select tests.throws_like($$select public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'reported') from job$$, 'einvoice_not_sealed', 'اللي ما اتختمتش ما تبقاش وصلت');
select tests.ok(public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'a')), 'الختم') from job;
select tests.ok(not public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'b')), 'ما تتختمش مرتين') from job;
-- الشبكة وقعت: تستنى، والباقي يكمّل
select tests.ok(public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'retry', 503, 'http_503'), 'إعادة') from job;
select tests.ok(not public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'rejected', 400), 'نتيجة متأخرة من قفل قديم ما تتسجلش') from job;
delete from job;
insert into job select public.einvoice_next();
reset role;
select tests.ok(j ->> 'icv' = '2' and j ->> 'pih' = (tests.q(3)).hash and j ->> 'id' = (tests.q(4)).id::text, 'التانية مربوطة بـ hash الأولى') from job;
select tests.ok((tests.q(3)).attempts = 1 and (tests.q(3)).next_attempt_at between now() + interval '50 seconds' and now() + interval '70 seconds', 'أول إعادة بعد دقيقة');
select tests.throws_like($$update public.einvoice_queue set xml = '<y/>' where id = (tests.q(3)).id$$, 'einvoice_immutable', 'المختوم ما يتغيرش');
select tests.throws_like($$delete from public.einvoice_queue where id = (tests.q(3)).id$$, 'einvoice_immutable', 'ولا يتمسح');
-- العامل وقع والقفل خلص: حد تاني ياخدها بنفس الرقم
update public.einvoice_queue set locked_until = now() - interval '1 second' where id = (tests.q(4)).id;
set role service_role;
create temp table job2 as select public.einvoice_next() j;
select tests.ok((select j ->> 'id' from job) = j ->> 'id' and j ->> 'icv' = '2', 'القفل خلص: نفس الشغلانة ونفس الرقم') from job2;
select tests.ok(not public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'old')), 'العامل القديم ما يختمش') from job;
select tests.ok(public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'c')), 'الجديد يختم') from job2;
select tests.ok(public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'rejected', 400, 'BR-X'), 'الهيئة رفضت') from job2;
delete from job; delete from job2;
reset role;

-- أرقام المستند: بنود + ضريبة = الإجمالي بالهللة
insert into job select app.einvoice_payload((tests.q(5)).id);
select tests.ok((j ->> 'total')::numeric = 7 * 3.33 + 23 and (j ->> 'net')::numeric + (j ->> 'vat')::numeric = (j ->> 'total')::numeric
  and (j ->> 'vat')::numeric = (select vat from public.invoices where order_id = tests.eoid(5))
  and (select sum((l ->> 'net')::numeric) from jsonb_array_elements(j -> 'lines') l) = (j ->> 'net')::numeric
  and (select bool_and((l ->> 'net')::numeric + (l ->> 'vat')::numeric = (l ->> 'total')::numeric) from jsonb_array_elements(j -> 'lines') l), 'البنود = الصافي = الإجمالي − الضريبة (BR-CO-10 و15)') from job;
select tests.ok(j ->> 'paymentMeans' = '10' and j -> 'seller' ->> 'postalCode' = '12345' and j ->> 'issueDate' = to_char(now() at time zone 'Asia/Riyadh', 'YYYY-MM-DD'), 'الدفع والعنوان وتاريخ الرياض') from job;
delete from job;
-- الضريبة على الصافي بتفرق هللة بالكتير عن المتخزن لأي مبلغ (سماح BR-CO-17 هللة لكل بند)
select tests.ok((select max(abs(round((c - round(c * 15 / 115, 2)) * 0.15, 2) - round(c * 15 / 115, 2))) from (select g / 100.0 c from generate_series(1, 20000) g) x) <= 0.01, 'BR-CO-17 لكل مبلغ لحد 200 ر.س');

-- المرفوضة: نسخة جديدة برقم جديد، والقديمة تفضل في السلسلة
set role service_role;
select public.einvoice_reissue((tests.q(4)).id);
select tests.throws_like($$select public.einvoice_reissue((tests.q(3)).id)$$, 'einvoice_not_rejected', 'اللي مستنية ما تتعادش');
insert into job select public.einvoice_next(); -- 5
select public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'd')), public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'warned', 202, 'w') from job;
delete from job;
insert into job select public.einvoice_next(); -- بديلة 4
select public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'e')), public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'reported', 200) from job;
delete from job;
reset role;
select tests.ok((tests.q(4)).icv = 4 and (tests.q(4)).status = 'reported' and (tests.q(4)).due_at = (select issued_at + interval '24 hours' from public.invoices where order_id = tests.eoid(4)), 'النسخة المتصلحة خدت رقم 4 ومهلتها من البيع الأصلي');
select tests.ok((select bool_and(q.pih = coalesce(p.hash, 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==')) and count(*) = 4
  from public.einvoice_queue q left join public.einvoice_queue p on p.unit_id = q.unit_id and p.icv = q.icv - 1 where q.icv is not null), 'السلسلة متصلة من غير فجوات');

-- ---------- 5) الإشعار الدائن، والبيانات الغلط ----------
select tests.login('00000000-0000-0000-0000-000000000950');
set role authenticated;
select public.cancel_order(tests.eoid(5), 'العميل ألغى', true);
select tests.einv_sale(6, 2);
reset role;
insert into job select app.einvoice_payload(q.id) from public.einvoice_queue q where q.credit_note_id is not null;
select tests.ok(j ->> 'kind' = 'credit_note' and j ->> 'reason' = 'العميل ألغى' and j ->> 'number' = 'CN-1'
  and j ->> 'originalNumber' = (select number::text from public.invoices where order_id = tests.eoid(5)), 'الإشعار الدائن مربوط بفاتورته وبسببه (BR-KSA-17 و56)') from job;
delete from job;
alter table public.order_items disable trigger user;
update public.order_items set qty = qty + 1 where order_id = tests.eoid(6); -- بنود مش مطابقة للإجمالي
alter table public.order_items enable trigger user;
set role service_role;
insert into job select public.einvoice_next(); -- الإشعار
select public.einvoice_seal((j ->> 'id')::uuid, (j ->> 'token')::uuid, tests.fake_doc(j, 'f')), public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'reported', 200) from job;
select tests.ok(public.einvoice_next() is null, 'المستند الغلط اتشال من الدور');
delete from job;
reset role;
select tests.ok((tests.q(6)).status = 'blocked' and (tests.q(6)).last_error = 'einvoice_items_mismatch' and (tests.q(6)).icv is null, 'بنود مش مطابقة: ما خدتش رقم وظاهرة');

-- ---------- 6) حالة المالك، والإيقاف، وتغيير البيئة ----------
select tests.login('00000000-0000-0000-0000-000000000950');
set role authenticated;
select public.place_order(t, jsonb_build_object('id', tests.eoid(7), 'truck_id', k, 'paid', true, 'payment_method', 'cash', 'items', jsonb_build_array(jsonb_build_object('product_id', p2, 'qty', 1)))) from e;
reset role;
select tests.ok((tests.q(7)).status = 'queued', 'من غير ما حد يطلب: الطلب المدفوع خد فاتورته ودخل الطابور');
-- بيع من غير فاتورة (قديم، أو بياناته كانت ناقصة) لازم يبان
alter table public.orders disable trigger orders_auto_invoice_insert;
set role authenticated;
select public.place_order(t, jsonb_build_object('id', tests.eoid(10), 'truck_id', k, 'paid', true, 'payment_method', 'cash', 'items', jsonb_build_array(jsonb_build_object('product_id', p2, 'qty', 1)))) from e;
reset role;
alter table public.orders enable trigger orders_auto_invoice_insert;
set role authenticated;
select tests.ok(public.einvoice_status(t) @> '{"linked": true, "environment": "sandbox", "paused": false, "delivered": 3, "waiting": 2, "overdue": 0, "problem": 1, "uninvoiced": 1}', 'حالة المالك بالعدد') from e;
reset role;
update public.einvoice_queue set next_attempt_at = now() where status = 'sealed';
set role service_role;
select public.einvoice_set_state(t, 'paused') from e;
select tests.ok(public.einvoice_next() is null, 'الموقوفة ما يتبعتلهاش حاجة');
reset role;
set role authenticated;
select tests.einv_sale(8, 1);
reset role;
select tests.ok((tests.q(8)).status = 'queued', 'الموقوفة: الفاتورة تستنى وما تضيعش');
set role service_role;
create temp table old_unit as select public.einvoice_credentials(t) ->> 'unitId' u from e;
select public.einvoice_save_link(t, '{"environment": "production"}') from e;
select tests.ok(public.einvoice_credentials(t) ->> 'sealed' is null and public.einvoice_credentials(t) ->> 'unitId' <> u, 'بيئة جديدة: وحدة ومفاتيح جديدة') from e, old_unit;
select tests.throws_like($$select public.einvoice_set_state(t, 'active') from e$$, 'einvoice_keys_missing', 'التشغيل محتاج مفاتيحه هو');
select public.einvoice_save_keys(t, (public.einvoice_credentials(t) ->> 'unitId')::uuid, 'v1.aa.bb.cc') from e;
select public.einvoice_set_state(t, 'active') from e;
select tests.ok(public.einvoice_next() is null, 'فواتير التجربة ما تروحش للتشغيل');
reset role;
set role authenticated;
select tests.einv_sale(9, 1);
reset role;
set role service_role;
insert into job select public.einvoice_next();
select tests.ok(j ->> 'icv' = '1', 'سلسلة التشغيل بتبدأ من 1') from job;
select tests.throws_like($$select public.einvoice_save_link(t, '{"environment": "sandbox"}') from e$$, 'einvoice_unfinished', 'ما نسيبش تشغيل وفيه فواتير ما وصلتش');
reset role;
select tests.ok((select count(*) from public.audit_log where tenant_id = (select t from e) and entity = 'einvoice' and action in ('save_link', 'save_keys', 'state', 'rejected', 'reissue')) >= 8, 'كل تغيير في الربط متسجل');

-- لو الإعادة طوّلت: بحد أقصى ساعة، أو اللي الهيئة طلبته
update public.einvoice_queue set attempts = 50 where id = (select (j ->> 'id')::uuid from job);
set role service_role;
select public.einvoice_result((j ->> 'id')::uuid, (j ->> 'token')::uuid, 'retry', 500) from job;
reset role;
select tests.ok((tests.q(9)).next_attempt_at between now() + interval '59 minutes' and now() + interval '61 minutes' and (tests.q(9)).status = 'queued', 'أقصى انتظار ساعة، ومن غير يأس');

-- المفتاح اتصلح: ما نستناش الساعة
set role service_role;
select public.einvoice_save_keys(t, (public.einvoice_credentials(t) ->> 'unitId')::uuid, 'v1.aa.bb.dd') from e;
select tests.ok(public.einvoice_next() ->> 'icv' = '1', 'بعد تصليح المفتاح الطابور يكمّل فوراً');
reset role;

begin;
delete from public.tenants where slug = 'einv';
select tests.ok(tests.qn() = 0, 'مسح العميل كله مسح طابوره ومفاتيحه');
rollback;

-- نرجّع البنود زي ما كانت، عشان الثوابت في الملفات اللي بعده تفضل سليمة
alter table public.order_items disable trigger user;
update public.order_items set qty = qty - 1 where order_id = tests.eoid(6);
alter table public.order_items enable trigger user;

\o
\echo ALL EINVOICE TESTS PASSED
