-- =====================================================================
-- المرحلة 9-أ: سجل الأخطاء، حد المحاولات، شهادة «فاتورة»، مسح بيانات عميل
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000f90' || g)::uuid, 'ops' || g || '@test' from generate_series(0, 3) g;
select tests.login('00000000-0000-0000-0000-00000000f900');
set role authenticated;
select public.create_tenant('عربة الحماية', 'ops', 'coffee', 'المالك');
reset role;
create temp table op as select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() p from public.tenants t where slug = 'ops';
grant select on op to authenticated, service_role;
insert into public.products (id, tenant_id, name, price, cost) select p, t, 'قهوة الحماية', 10, 4 from op;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-00000000f901'::uuid, 'مدير', 'admin'::app.member_role, null::uuid from op union all
select t, '00000000-0000-0000-0000-00000000f902'::uuid, 'مندوب', 'runner', k from op;

-- ---------- 1) سجل الأخطاء ----------
set role service_role;
select public.log_app_error('40p01', 'pay_order', 'abc1234', '00000000-0000-0000-0000-00000000f902');
select public.log_app_error('40p01', 'pay_order', 'abc1234', null, (select t from op));
select public.log_app_error('40p01', 'pay_order', 'abc1234', null, null, 'ops');
reset role;
select tests.ok((select count(*) = 1 and sum(count) = 3 from public.app_errors where tenant_id = (select t from op)), 'نفس الخطأ 3 مرات = صف واحد وعدده 3، والعربة اتعرفت من المستخدم والعميل والرابط');
select tests.throws_like($$select public.log_app_error('0501234567', 'pay_order', 'dev')$$, 'app_errors_code', 'رقم جوال ما يتسجلش كأنه كود');
select tests.throws_like($$select public.log_app_error('x', '/t/ops/order/0501234567', 'dev')$$, 'app_errors_screen', 'ولا كأنه شاشة');
select tests.throws_like($$select public.log_app_error('لوحة أ ب ج', 'pay_order', 'dev')$$, 'app_errors_code', 'ولا كلام عربي (لوحة أو اسم)');
select public.log_app_error('e' || g, 'products', 'dev', null, (select t from op)) from generate_series(1, 300) g;
select tests.ok((select count(*) = 101 from public.app_errors where tenant_id = (select t from op))
  and (select count = 201 from public.app_errors where tenant_id = (select t from op) and code = 'too_many'), 'جهاز خربان بيبعت 300 خطأ مختلف: 100 صف وصف واحد بيعد الباقي');
select public.log_app_error('40p01', 'pay_order', 'abc1234', null, (select t from op));
select tests.ok((select count = 4 from public.app_errors where tenant_id = (select t from op) and code = '40p01'), 'والخطأ المسجل قبلها لسه بيتعد');
select public.log_app_error('x1', 'login', 'dev');
select tests.ok(exists (select 1 from public.app_errors where tenant_id is null and code = 'x1'), 'عربة مليانة ما بتمنعش أخطاء غيرها');
update public.app_errors set last_at = now() - interval '91 days' where code = 'x1';
select public.log_app_error('x2', 'login', 'dev');
select tests.ok(not exists (select 1 from public.app_errors where code = 'x1'), 'الأقدم من 90 يوم بيتمسح');

select tests.login('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select tests.throws_like($$select public.platform_errors()$$, 'forbidden', 'المطوّر من غير كود المصادقة ما يشوفش الأخطاء');
reset role;
select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select tests.ok(public.platform_errors() -> 0 ->> 'screen' = 'pay_order' and (public.platform_errors() -> 0 ->> 'critical')::boolean, 'خطأ الدفع فوق رغم إن غيره أحدث');
reset role;

-- ---------- 2) حد المحاولات ----------
set role service_role;
select tests.ok((select bool_and(public.hit_rate_limit('pin_device', repeat('1', 64)) is null) from generate_series(1, 20)), '20 محاولة من الجهاز مسموحة');
select tests.ok(public.hit_rate_limit('pin_device', repeat('1', 64)) > now(), 'والـ 21 مقفولة ومعاها وقت الفك');
select tests.ok(public.hit_rate_limit('pin_device', repeat('2', 64)) is null, 'جهاز تاني على نفس النت شغال');
select tests.ok(public.hit_rate_limit('pin_ip', repeat('1', 64)) is null, 'كل نوع ليه عدّاده');
select public.hit_rate_limit('pin_device', repeat('3', 64)), public.hit_rate_limit('pin_device', repeat('3', 64), -1) from generate_series(1, 40);
select tests.ok(public.hit_rate_limit('pin_device', repeat('3', 64)) is null, '40 دخول ناجح ما بيقفلوش الجهاز');
select tests.throws_like($$select public.hit_rate_limit('pin_ip', '10.0.0.1')$$, 'rate_limits_key', 'عنوان IP صريح ما يتخزنش');
select tests.throws_like($$select public.hit_rate_limit('xx', repeat('1', 64))$$, 'invalid_kind', 'نوع مش معروف مرفوض');
reset role;
update public.rate_limits set window_ends = now() - interval '1 second' where key = repeat('1', 64);
select tests.ok(public.hit_rate_limit('pin_device', repeat('1', 64)) is null, 'بعد المدة بيتفتح لوحده');

-- ---------- 3) «فاتورة» ----------
update public.tenants set vat_number = '310000000000003' where slug = 'ops';
insert into public.einvoice_links (tenant_id, environment, seller_id, street, building_no, district, city, postal_code)
select t, 'sandbox', '1010010000', 'شارع', '1234', 'حي', 'الرياض', '12345' from op;
create function tests.links() returns jsonb language sql as $$ select public.platform_einvoice_links((select t from op)) -> 0 $$;
grant execute on function tests.links() to authenticated;
create function tests.cert(p_at timestamptz) returns text language plpgsql security definer as $$
begin update public.einvoice_keys set expires_at = p_at where tenant_id = (select t from op); return tests.links() ->> 'cert'; end $$;

select tests.login_mfa('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select tests.throws_like($$select public.platform_einvoice_state((select t from op), false, 'x')$$, 'einvoice_not_linked', 'المطوّر ما يفعّلش ربط المالك لسه ما خلصهوش');
reset role;
select public.einvoice_finish(t, '00000000-0000-0000-0000-00000000f900', (select unit_id from public.einvoice_links where tenant_id = t), '310000000000003', 'v1.a.b.c', now() + interval '1 year') from op;
select tests.ok(tests.cert(now() + interval '31 days') = 'ok' and tests.cert(now() + interval '29 days') = 'month' and tests.cert(now() + interval '6 days') = 'week'
  and tests.cert(now() - interval '1 minute') = 'expired' and tests.cert(null) = 'unknown', 'تنبيه الشهادة قبلها بـ 30 يوم وبعدين 7 وبعد ما تنتهي');
set role authenticated;
select tests.throws_like($$select public.platform_einvoice_state((select t from op), true, '  ')$$, 'reason_required', 'إيقاف الربط من غير سبب مرفوض');
select public.platform_einvoice_state((select t from op), true, 'الشهادة خلصت');
select tests.ok(tests.links() ->> 'state' = 'paused', 'المطوّر وقّف الربط');
reset role;
select tests.ok((select actor = '00000000-0000-0000-0000-0000000000ff' and data @> '{"from": "active", "to": "paused", "reason": "الشهادة خلصت"}' from public.audit_log
  where tenant_id = (select t from op) and entity = 'einvoice' and action = 'state' order by id desc limit 1), 'والإيقاف اتسجل: مين، ومن إيه لإيه، وليه');
set role authenticated;
select public.platform_einvoice_state((select t from op), false, 'اتجددت');
select tests.ok(tests.links() ->> 'state' = 'active', 'ورجّعه');
reset role;
delete from public.einvoice_links where tenant_id = (select t from op);

-- ---------- 4) مسح بيانات عميل ----------
create function tests.op_sell(n int, x jsonb) returns uuid language sql as $$
  select (public.place_order(t, jsonb_build_object('id', ('f9000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'truck_id', k,
    'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', n, 'note', 'حق ' || (x ->> 'phone')))) || x)).customer_id from op $$;
grant execute on function tests.op_sell(int, jsonb) to authenticated;
create function tests.op_money() returns jsonb language sql security definer as $$
  select jsonb_build_object(
    'orders', (select jsonb_agg(jsonb_build_array(o.id, o.number, o.status, o.payment_status, o.subtotal, o.total, o.cost_total, o.customer_id) order by o.id) from public.orders o where o.tenant_id = t),
    'payments', (select jsonb_agg(to_jsonb(y) order by y.id) from public.payments y where y.tenant_id = t),
    'invoices', (select jsonb_agg(to_jsonb(i) order by i.id) from public.invoices i where i.tenant_id = t),
    'customers', (select jsonb_agg(jsonb_build_array(c.id, c.orders_count, c.total_paid) order by c.id) from public.customers c where c.tenant_id = t)) from op $$;
-- أي مكان في الداتابيز فيه لوحة العميل أو جواله (كل الجداول، مش اللي فاكرينها بس)
create function tests.leaks(p_text text) returns text language plpgsql security definer as $$
declare r record; n bigint; v_out text := '';
begin
  for r in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('select count(*) from public.%I x where strpos(to_jsonb(x)::text, %L) > 0', r.relname, p_text) into n;
    if n > 0 then v_out := v_out || r.relname || ' '; end if;
  end loop;
  return v_out;
end $$;

select tests.login('00000000-0000-0000-0000-00000000f902');
set role authenticated;
select public.open_shift(t, k, 100) from op;
create temp table opc as select tests.op_sell(1, '{"plate": "OPS 77", "phone": "0501112223", "car_type": "كامري٧٧", "car_color": "أبيض", "note": "صاحب كامري٧٧", "paid": true, "payment_method": "cash"}') c;
select tests.op_sell(2, '{"plate": "OPS 77", "phone": "0501112223", "paid": true, "payment_method": "cash"}');
select tests.op_sell(3, '{"plate": "KEEP 1", "phone": "0509998887", "paid": true, "payment_method": "cash"}');
select public.report_rejected(t, jsonb_build_object('id', gen_random_uuid(), 'truck_id', k, 'plate', 'ops77', 'phone', '0501112223', 'client_total', 10), 'bad') from op;
select tests.throws_like($$select public.erase_customer((select c from opc))$$, 'forbidden', 'المندوب ما يمسحش عميل');
select tests.throws_like($$select public.find_customers((select t from op), '')$$, 'forbidden', 'ولا يبحث في العملاء');
reset role;
select tests.login('00000000-0000-0000-0000-00000000f901');
set role authenticated;
select tests.throws_like($$select public.erase_customer((select c from opc))$$, 'forbidden', 'ولا المدير');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.throws_like($$select public.erase_customer((select c from opc))$$, 'forbidden', 'ولا مالك عربة تانية');
reset role;

select tests.login('00000000-0000-0000-0000-00000000f900');
set role authenticated;
select tests.ok(jsonb_array_length(public.find_customers((select t from op), 'ops 7')) = 1 and jsonb_array_length(public.find_customers((select t from op), '111222')) = 1
  and jsonb_array_length(public.find_customers((select t from op), '')) = 2 and jsonb_array_length(public.find_customers((select t from op), '%')) = 0, 'المالك يبحث باللوحة أو الجوال');
select tests.throws_like($$select public.erase_customer((select c from opc))$$, 'customer_has_open_order', 'عميل ليه طلب مفتوح ما يتمسحش: المندوب محتاج اللوحة');
reset role;
update public.orders set status = 'preparing' where tenant_id = (select t from op) and plate = 'OPS77';
update public.orders set status = 'ready' where tenant_id = (select t from op) and plate = 'OPS77';
update public.orders set status = 'delivered' where tenant_id = (select t from op) and plate = 'OPS77';
select tests.ok(tests.leaks('OPS77') <> '' and tests.leaks('0501112223') <> '', 'قبل المسح البيانات موجودة: ' || tests.leaks('0501112223'));
create temp table opm as select tests.op_money() m;

set role authenticated;
select public.erase_customer((select c from opc));
select public.erase_customer((select c from opc)); -- تاني مرة: ولا حاجة
select tests.ok(jsonb_array_length(public.find_customers((select t from op), '')) = 1, 'الممسوح ما بيظهرش في البحث، والعميل التاني زي ما هو');
reset role;
select tests.ok(tests.leaks('OPS77') || tests.leaks('ops77') || tests.leaks('0501112223') || tests.leaks('كامري٧٧') = '', 'بعد المسح: ولا جدول فيه اللوحة أو الجوال أو السيارة: ' || tests.leaks('OPS77') || tests.leaks('ops77') || tests.leaks('0501112223') || tests.leaks('كامري٧٧'));
set role authenticated;
select tests.throws_like($$select public.set_order_car((select id from public.orders where customer_id = (select c from opc) limit 1), 'كامري', 'أبيض')$$, 'not_found', 'تحديد السيارة بعد الطلب ما يرجّعش بيانات لعميل ممسوح');
reset role;
select tests.ok((select m from opm) = tests.op_money(), 'والطلبات والدفتر والفواتير وإجماليات العملاء بالظبط زي قبل');
select tests.ok(tests.leaks('KEEP1') <> '' and tests.leaks('0509998887') <> '', 'وبيانات العميل التاني ما اتلمستش');
select tests.ok((select count(*) = 1 from public.audit_log where tenant_id = (select t from op) and action = 'erase' and entity = 'customer' and data = '{"orders": 2}'), 'والمسح اتسجل مرة واحدة من غير هوية');
select tests.throws_like($$update public.customers set phone = '0501112223' where id = (select c from opc)$$, 'not_found', 'وما ينفعش حد يرجّع له بياناته');

select tests.login('00000000-0000-0000-0000-00000000f902');
set role authenticated;
select tests.ok(tests.op_sell(4, '{"plate": "OPS 77"}') <> (select c from opc), 'لو رجع يشتري: عميل جديد من الصفر');
reset role;
select tests.ok((select count(*) = 0 from tests.check_invariants((select t from op))), 'والثوابت سليمة');

\o
\echo ALL OPS TESTS PASSED
