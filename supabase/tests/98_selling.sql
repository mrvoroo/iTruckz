-- =====================================================================
-- المرحلة 4: الاختيارات بسعرها، «خلص»، الخصم، وتعديل الطلب. والسرقة بنداء مباشر.
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000098' || g)::uuid, 's' || g || '@test' from generate_series(0, 5) g;
select tests.as_user(980);
set role authenticated;
select public.create_tenant('برجر الاختبار', 'sell-a', 'burger', 'المالك');
reset role;
select tests.as_user(985);
set role authenticated;
select public.create_tenant('عربة تانية', 'sell-b', 'coffee', 'المالك ب');
reset role;
drop table if exists g;
create temp table g as
select t.id t, (select id from public.trucks where tenant_id = t.id) k, gen_random_uuid() burger, gen_random_uuid() water, gen_random_uuid() cheap,
  gen_random_uuid() bank, null::uuid gsize, null::uuid gadd, (select id from public.tenants where slug = 'sell-b') t2
from public.tenants t where slug = 'sell-a';
grant select on g to authenticated, service_role;
insert into public.products (id, tenant_id, name, price, cost) select burger, t, 'برجر', 20, 8 from g union all select water, t, 'ماء', 2, 0.5 from g union all select cheap, t, 'كرك', 9.99, 3 from g;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id)
select t, '00000000-0000-0000-0000-000000000981'::uuid, 'أدمن', 'admin'::app.member_role, null::uuid from g union all
select t, '00000000-0000-0000-0000-000000000982'::uuid, 'مندوب', 'runner', k from g union all
select t, '00000000-0000-0000-0000-000000000983'::uuid, 'مطبخ', 'kitchen', k from g union all
select t, '00000000-0000-0000-0000-000000000984'::uuid, 'مندوب 2', 'runner', k from g;
insert into public.bank_accounts (id, tenant_id, label, account) select bank, t, 'الراجحي', '123456' from g;

create or replace function tests.sid(n int) returns uuid language sql immutable as $$ select ('98000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function tests.opt(p_name text) returns uuid language sql security definer as $$ select o.id from public.options o join g on g.t = o.tenant_id where o.name = p_name order by o.active desc limit 1 $$;
create or replace function tests.line(p uuid, q int, variadic o text[] default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object('product_id', p, 'qty', q, 'options', coalesce((select jsonb_agg(tests.opt(x)) from unnest(o) x), '[]')) $$;
create or replace function tests.place(n int, items jsonb, x jsonb default '{}') returns public.orders language sql as $$
  select public.place_order(t, jsonb_build_object('id', tests.sid(n), 'truck_id', k, 'items', items) || x) from g $$;
create or replace function tests.ord(n int) returns public.orders language sql security definer as $$ select o from public.orders o where id = tests.sid(n) $$;
create or replace function tests.item(n int, p_name text) returns uuid language sql security definer as $$ select id from public.order_items where order_id = tests.sid(n) and name = p_name order by added_at nulls first limit 1 $$;
create or replace function tests.salert(p_kind text, p_like text default '') returns bigint language sql security definer as $$
  select count(*) from public.alerts a join g on g.t = a.tenant_id where a.kind = p_kind and a.data::text like '%' || p_like || '%' $$;
create or replace function tests.slog(n int, p_action text) returns jsonb language sql security definer as $$
  select data from public.audit_log where entity_id = tests.sid(n)::text and action = p_action order by id desc limit 1 $$;
create or replace function tests.approve(n int, p_kind text, p_value numeric, p_max numeric, p_by int default 982) returns void language sql security definer as $$
  select public.approve_discount(t, tests.sid(n), p_kind, p_value, p_max, ('00000000-0000-0000-0000-000000000' || p_by)::uuid,
    (select id from public.memberships m where m.tenant_id = t and m.role = 'admin')) from g $$;
grant execute on all functions in schema tests to authenticated, service_role;
\set cash '{"paid": true, "payment_method": "cash"}'

-- ---------- 1) المنيو ----------
select tests.as_user(981);
set role authenticated;
select public.save_option_group(t, '{"name": "الحجم", "min_pick": 1, "max_pick": 1, "options": [{"name": "عادي", "price": 0}, {"name": "كبير", "price": 3, "cost": 1}]}'::jsonb || jsonb_build_object('products', jsonb_build_array(burger))) from g;
select public.save_option_group(t, '{"name": "الإضافات", "min_pick": 0, "max_pick": 2, "options": [{"name": "من غير بصل"}, {"name": "جبن زيادة", "price": 2, "cost": 0.7}, {"name": "بيض", "price": 1.5}]}'::jsonb || jsonb_build_object('products', jsonb_build_array(burger))) from g;
select tests.ok((select count(*) from public.options_with_cost((select t from g))) = 5, 'المدير يشوف الاختيارات بتكلفتها');
-- حفظ من غير تغيير ما يكتبش في السجل
select count(*) as n from public.audit_log where entity = 'options' \gset same_
select public.save_option_group(g.t, jsonb_build_object('id', o.id, 'name', o.name, 'min_pick', o.min_pick, 'max_pick', o.max_pick, 'ask', o.ask, 'options',
  (select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'price', x.price, 'cost', x.cost) order by p.sort) from public.options_with_cost(g.t) x join public.options p on p.id = x.id where x.group_id = o.id)))
from g, public.option_groups o where o.tenant_id = g.t and o.name = 'الإضافات';
select tests.ok(count(*) = :same_n, 'حفظ من غير تغيير ما يكتبش في سجل العمليات') from public.audit_log where entity = 'options';
select tests.throws_like($$select public.save_option_group(t, '{"name": "x", "options": []}') from g$$, 'invalid_group', 'مجموعة فاضية مرفوضة');
select tests.throws_like($$select public.save_option_group(t, '{"name": "x", "min_pick": 2, "max_pick": 2, "options": [{"name": "a"}]}') from g$$, 'invalid_group', 'إجباري أكتر من الموجود مرفوض');
select tests.throws_like($$select public.save_option_group(t, '{"name": "x", "options": [{"name": "a", "price": -1}]}') from g$$, 'invalid_group', 'سعر بالسالب مرفوض');
select tests.throws_like($$select public.save_option_group(t, '{"name": "x", "options": [{"name": "a", "price": "NaN"}]}') from g$$, 'invalid_group', 'سعر NaN مرفوض');
select tests.throws_like($$select public.save_option_group(t2, '{"name": "x", "options": [{"name": "a"}]}') from g$$, 'forbidden', 'مدير ما يعدّلش منيو عربة تانية');
reset role;
update g set gsize = (select id from public.option_groups where tenant_id = t and name = 'الحجم'), gadd = (select id from public.option_groups where tenant_id = t and name = 'الإضافات');
select tests.ok((select count(*) from public.audit_log a, g where a.tenant_id = t and a.entity in ('options', 'option_groups')) = 9, 'كل تغيير في الاختيارات متسجل');

do $$ declare u int; q text; begin
  foreach u in array array[982, 983] loop
    perform tests.as_user(u);
    set local role authenticated;
    foreach q in array array['select public.save_option_group(t, ''{"name": "x", "options": [{"name": "a"}]}'') from g', 'select public.delete_option_group(gsize) from g',
      'select public.set_product_groups(burger, ''{}'') from g', 'select * from public.options_with_cost((select t from g))'] loop
      perform tests.throws_like(q, 'forbidden', u || ': ' || left(q, 40));
    end loop;
    foreach q in array array['select cost from public.options', 'update public.options set price = 0', 'insert into public.order_discounts select * from public.order_discounts', 'update public.orders set discount_amount = 5',
      'delete from public.order_items', 'update public.order_items set unit_price = 0', 'select unit_cost from public.order_item_options', 'select unit_cost from public.order_removals', 'delete from public.order_removals',
      'insert into public.discount_approvals select * from public.discount_approvals', 'select tests.sid(1), public.approve_discount(t, tests.sid(1), ''percent'', 100, 100, auth.uid(), t) from g',
      'select app.price_items(t, ''[]'', null, true, null) from g', 'update public.product_option_groups set sort = 1', 'update public.alert_rules set discount_limit = 100'] loop
      perform tests.throws_like(q, 'permission denied', u || ': ' || left(q, 50));
    end loop;
    perform tests.throws_like('select public.set_alert_rules(t, ''{"discount_limit": 100}'') from g', 'forbidden', u || ' ما يغيّرش حد الخصم');
    reset role;
  end loop;
end $$;
select tests.as_user(985);
set role authenticated;
select tests.ok(tests.cnt('select id from public.options where tenant_id = (select t from g)') + tests.cnt('select id from public.option_groups where tenant_id = (select t from g)')
  + tests.cnt('select group_id from public.product_option_groups where tenant_id = (select t from g)') + tests.cnt('select option_id from public.option_prices where tenant_id = (select t from g)') = 0, 'مالك تاني ما يشوفش الاختيارات');
select tests.throws_like($$select public.set_sold_out(burger, true) from g$$, 'forbidden', 'ولا يقول على منتج غيره إنه خلص');
select tests.throws_like($$select public.discount_limit(t) from g$$, 'forbidden', 'ولا يشوف حد الخصم');
reset role;

-- ---------- 2) الطلب بالاختيارات ----------
select tests.as_user(982);
set role authenticated;
select public.open_shift(t, k, 0) from g;
select tests.ok((tests.place(1, jsonb_build_array(tests.line(burger, 2, 'كبير', 'من غير بصل', 'جبن زيادة')))).total = 50, 'برجر بـ 3 اختيارات: (20 + 3 + 0 + 2) × 2') from g;
select tests.ok((select unit_price = 25 and base_price = 20 from public.order_items where order_id = tests.sid(1)), 'سعر السطر = المنتج + اختياراته');
select tests.ok((select string_agg(name, ',' order by n) from public.order_item_options where order_item_id = tests.item(1, 'برجر')) = 'كبير,من غير بصل,جبن زيادة', 'الاختيارات متسجلة بالترتيب');
reset role;
select tests.ok((tests.ord(1)).cost_total = 2 * (8 + 1 + 0.7), 'والتكلفة معاها');
select tests.as_user(982);
set role authenticated;
select tests.place(2, jsonb_build_array(tests.line(burger, 1, 'عادي'), tests.line(burger, 1, 'كبير'))) from g;
select tests.ok(tests.cnt('select 1 from public.order_items where order_id = tests.sid(2)') = 2 and (tests.ord(2)).total = 43, 'نفس المنتج باختيارين مختلفين: سطرين');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1))) from g$$, 'option_required', 'اختيار إجباري ناقص مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1, 'عادي', 'كبير'))) from g$$, 'option_limit', 'حجمين مع بعض مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1, 'عادي', 'من غير بصل', 'جبن زيادة', 'بيض'))) from g$$, 'option_limit', 'أكتر من الحد مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1, 'عادي', 'بيض', 'بيض'))) from g$$, 'option_twice', 'نفس الاختيار مرتين مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(water, 1, 'كبير'))) from g$$, 'option_unavailable', 'اختيار مش بتاع المنتج مرفوض');
reset role;
create temp table foreign_opt as select o.id from public.options o, g where o.tenant_id = g.t2 limit 1;
grant select on foreign_opt to authenticated;
select tests.ok((select count(*) from foreign_opt) = 1, 'العربة الجديدة بمنتجات سكر: مجموعة السكر جاهزة');
select tests.as_user(982);
set role authenticated;
select tests.throws_like($$select tests.place(90, jsonb_build_array(jsonb_build_object('product_id', burger, 'options', jsonb_build_array((select id from foreign_opt))))) from g$$, 'unknown_option', 'اختيار من عربة تانية مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(jsonb_build_object('product_id', burger, 'options', jsonb_build_array((select id from foreign_opt)))), '{"offline": true}') from g$$, 'unknown_option', 'حتى لو قال بدون نت');
-- بدون نت: البيع حصل، فيتقبل ويتعلّم
select tests.place(3, jsonb_build_array(tests.line(burger, 1)), '{"offline": true}') from g;
select tests.ok((tests.ord(3)).total = 20 and tests.slog(3, 'old_menu') is not null and tests.salert('old_menu') = 1, 'بدون نت واختيار إجباري ناقص: اتقبل والمالك عرف');
reset role;

-- السكر
select tests.as_user(985);
set role authenticated;
select public.place_order(t2, jsonb_build_object('id', tests.sid(200), 'truck_id', (select id from public.trucks where tenant_id = t2), 'items', jsonb_build_array(
  jsonb_build_object('product_id', (select id from public.products where tenant_id = t2 and name = 'لاتيه'), 'sugar', 'extra'),
  jsonb_build_object('product_id', (select id from public.products where tenant_id = t2 and name = 'أمريكانو'))))) from g;
select tests.ok((select string_agg(x.name || x.is_default, ',' order by i.name) from public.order_item_options x join public.order_items i on i.id = x.order_item_id where i.order_id = tests.sid(200))
  = 'سكر عاديtrue,سكر زيادةfalse', 'جهاز قديم بيبعت sugar: اتقبل وبقى اختيار، ومن غيره العادي لوحده');
reset role;

-- سعر إضافة اتغير والجهاز بدون نت
select tests.as_user(982);
set role authenticated;
create temp table menu_at as select clock_timestamp() at;
grant select on menu_at to authenticated;
reset role;
select tests.as_user(981);
set role authenticated;
select public.save_option_group(t, jsonb_build_object('id', gadd, 'name', 'الإضافات', 'min_pick', 0, 'max_pick', 2, 'options', jsonb_build_array(
  jsonb_build_object('id', tests.opt('من غير بصل'), 'name', 'من غير بصل'), jsonb_build_object('id', tests.opt('جبن زيادة'), 'name', 'جبن زيادة', 'price', 4, 'cost', 0.7)))) from g;
reset role;
select tests.as_user(982);
set role authenticated;
select tests.place(4, jsonb_build_array(tests.line(burger, 1, 'عادي', 'جبن زيادة')), jsonb_build_object('offline', true, 'menu_at', (select at from menu_at), 'client_total', 22)) from g;
select tests.ok((tests.ord(4)).total = 22 and tests.slog(4, 'old_price') is not null and tests.slog(4, 'price_mismatch') is null, 'العميل دفع بسعر الإضافة القديم: يتحسب بيه ويتسجل');
select tests.place(5, jsonb_build_array(tests.line(burger, 1, 'عادي', 'جبن زيادة'))) from g;
select tests.ok((tests.ord(5)).total = 24, 'والطلب الجديد بالسعر الجديد');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1, 'عادي', 'بيض'))) from g$$, 'option_unavailable', 'اختيار اتشال من المنيو مرفوض');
reset role;

-- ---------- 3) خلص النهارده ----------
select tests.as_user(983);
set role authenticated;
select public.set_sold_out(water, true) from g;
reset role;
select tests.as_user(982);
set role authenticated;
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(water, 1))) from g$$, 'sold_out', 'المطبخ قال خلص: الطلب مرفوض');
select tests.place(6, jsonb_build_array(tests.line(water, 1)), '{"offline": true}') from g;
select tests.ok(tests.slog(6, 'sold_out_late') is not null, 'بدون نت: اتقبل بعلامة sold_out_late');
select tests.throws_like($$select public.edit_order(tests.sid(1), jsonb_build_array(tests.line(water, 1) || jsonb_build_object('id', gen_random_uuid()))) from g$$, 'sold_out', 'ولا يتضاف على طلب');
reset role;
update public.products set sold_out_on = sold_out_on - 1 where id = (select water from g);
select tests.as_user(982);
set role authenticated;
select tests.place(7, jsonb_build_array(tests.line(water, 1))) from g;
select tests.ok((tests.ord(7)).total = 2, 'اليوم اللي بعده رجع لوحده');

-- ---------- 4) الخصم ----------
select tests.place(10, jsonb_build_array(tests.line(cheap, 1)), '{"discount": {"kind": "percent", "value": 10, "reason": "زبون دايم"}, "client_total": 8.99}') from g;
select tests.ok((select (o.subtotal, o.discount_amount, o.total) = (9.99, 1.00, 8.99) from tests.ord(10) o) and tests.slog(10, 'price_mismatch') is null, 'خصم 10% على 9.99 بالهللة');
select tests.ok((select reason = 'زبون دايم' and approved_by is null and given_by = auth.uid() from public.order_discounts where order_id = tests.sid(10)) and tests.slog(10, 'discount') is not null, 'الخصم سطر لوحده بسببه ومين عمله');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(cheap, 1)), '{"discount": {"kind": "percent", "value": 10, "reason": " "}}') from g$$, 'discount_reason', 'من غير سبب مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(cheap, 1)), '{"discount": {"kind": "percent", "value": 10.5, "reason": "x"}}') from g$$, 'discount_needs_manager', 'فوق حد المندوب مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "amount", "value": 2.01, "reason": "x"}, "offline": true}') from g$$, 'discount_needs_manager', 'بالمبلغ نفس الحد، وبدون نت كمان');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(cheap, 1)), '{"discount": {"kind": "percent", "value": 100, "reason": "صاحبي"}}') from g$$, 'discount_needs_manager', '«مجاني» لصاحبه مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(cheap, 1)), '{"discount": {"kind": "amount", "value": -5, "reason": "x"}}') from g$$, 'invalid_discount', 'خصم بالسالب مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(cheap, 1)), '{"discount": {"kind": "amount", "value": "NaN", "reason": "x"}}') from g$$, 'invalid_discount', 'خصم NaN مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(cheap, 1)), '{"discount": {"kind": "amount", "value": 50, "reason": "x"}}') from g$$, 'invalid_discount', 'خصم أكبر من الطلب مرفوض');
-- T-14: العميل دفع كامل وبعدين «خصم»
select tests.place(11, jsonb_build_array(tests.line(burger, 1, 'عادي')), :'cash') from g;
select tests.throws_like($$select public.discount_order(tests.sid(11), '{"kind": "percent", "value": 5, "reason": "x"}')$$, 'discount_after_payment', 'T-14: خصم بعد القبض مرفوض');
reset role;
select tests.as_user(980);
set role authenticated;
select tests.throws_like($$select public.discount_order(tests.sid(11), '{"kind": "percent", "value": 5, "reason": "x"}')$$, 'discount_after_payment', 'حتى المالك: الحل مرتجع');
reset role;

-- موافقة المدير برمزه: لطلب واحد، وموظف واحد، ومبلغ أقصى
select tests.approve(12, 'percent', 50, 10);
select tests.approve(13, 'percent', 50, 10);
select tests.as_user(984);
set role authenticated;
select tests.throws_like($$select tests.place(13, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 50, "reason": "x"}}') from g$$, 'discount_needs_manager', 'موافقة مندوب تاني ما تنفعوش');
reset role;
select tests.as_user(982);
set role authenticated;
select tests.throws_like($$select tests.place(12, jsonb_build_array(tests.line(burger, 5, 'عادي')), '{"discount": {"kind": "percent", "value": 50, "reason": "x"}}') from g$$, 'discount_needs_manager', 'كبّر السلة بعد الموافقة: مرفوض');
select tests.throws_like($$select tests.place(12, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 60, "reason": "x"}}') from g$$, 'discount_needs_manager', 'نسبة غير اللي وافق عليها: مرفوض');
select tests.throws_like($$select tests.place(14, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 50, "reason": "x"}}') from g$$, 'discount_needs_manager', 'على طلب تاني: مرفوض');
select tests.place(12, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 50, "reason": "شكوى"}, "paid": true, "payment_method": "cash"}') from g;
select tests.ok((tests.ord(12)).total = 10 and (select approved_by from public.order_discounts where order_id = tests.sid(12)) = '00000000-0000-0000-0000-000000000981', 'بموافقة المدير: اتقبل ومتسجل مين وافق');
-- يكبّر الخصم المعتمد بإنه يضيف أصناف
select tests.place(13, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 50, "reason": "شكوى"}}') from g;
select public.edit_order(tests.sid(13), jsonb_build_array(tests.line(burger, 3, 'عادي') || jsonb_build_object('id', tests.sid(9001)))) from g;
select tests.ok((select (o.subtotal, o.discount_amount) = (80, 10) from tests.ord(13) o), 'المندوب ضاف أصناف: الخصم وقف عند اللي المدير وافق عليه');
select tests.throws_like($$select public.discount_order(tests.sid(13), '{"kind": "percent", "value": 1, "reason": "x"}')$$, 'discount_exists', 'خصم تاني على نفس الطلب مرفوض');
-- خصم بالمبلغ وبعدين يشيل أغلب الطلب
select tests.place(15, jsonb_build_array(tests.line(burger, 5, 'عادي'))) from g;
select public.discount_order(tests.sid(15), '{"kind": "amount", "value": 10, "reason": "تأخير"}');
select public.discount_order(tests.sid(15), '{"kind": "amount", "value": 10, "reason": "تأخير"}');
select tests.ok((tests.ord(15)).total = 90, 'دوستين = خصم واحد');
select public.edit_order(tests.sid(15), jsonb_build_array(jsonb_build_object('item_id', tests.item(15, 'برجر'), 'qty', 1)));
select tests.ok((select (o.subtotal, o.discount_amount) = (20, 2) from tests.ord(15) o), 'شال 4 من 5: الخصم نزل بنفس النسبة ومش 10 من 20');
reset role;
select tests.ok(tests.salert('many_discounts') = 1, 'خصومات المندوب عدّت 5% من مبيعاته: المالك عرف');

-- حد المالك
select tests.as_user(980);
set role authenticated;
select public.set_alert_rules(t, '{"discount_limit": 0}') from g;
reset role;
select tests.as_user(982);
set role authenticated;
select tests.ok(public.discount_limit(t) = 0, 'المندوب يعرف حده') from g;
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "amount", "value": 0.01, "reason": "x"}}') from g$$, 'discount_needs_manager', 'حد 0 يمنع أي خصم');
reset role;
select tests.as_user(980);
set role authenticated;
select tests.throws_like($$select public.set_alert_rules(t, '{"discount_limit": 101}') from g$$, 'invalid_rule', 'حد فوق 100% مرفوض');
select public.set_alert_rules(t, '{"discount_limit": 10}') from g;
reset role;

-- مجاني
select tests.as_user(981);
set role authenticated;
select tests.place(16, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 100, "reason": "ضيافة"}}') from g;
select tests.ok((select o.total = 0 and o.payment_status = 'paid' and o.paid_at is not null and o.vat_amount = 0 from tests.ord(16) o) and tests.paid_sum(tests.sid(16)) = 0 and tests.pays('order_id = tests.sid(16)') = 0,
  'مجاني من مدير: مدفوع ومن غير أي سطر في الدفتر');
select public.advance_order(tests.sid(16), 'ready');
select public.advance_order(tests.sid(16), 'delivered');
select tests.place(17, jsonb_build_array(tests.line(burger, 1, 'عادي'))) from g;
select public.discount_order(tests.sid(17), '{"kind": "amount", "value": 20, "reason": "ضيافة"}');
select tests.ok((tests.ord(17)).payment_status = 'paid', 'مجاني بعد الإرسال: نفس الكلام');
reset role;
select tests.ok(tests.salert('free_order') = 2, 'كل طلب مجاني: المالك يعرف');

-- خصم ثم إلغاء، وخصم ثم مرتجع
select tests.as_user(982);
set role authenticated;
select tests.place(18, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"plate": "خصم1", "discount": {"kind": "percent", "value": 10, "reason": "x"}, "paid": true, "payment_method": "cash"}') from g;
select tests.place(19, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"plate": "خصم1", "discount": {"kind": "percent", "value": 10, "reason": "x"}, "paid": true, "payment_method": "cash"}') from g;
select public.advance_order(tests.sid(19), 'ready');
select public.advance_order(tests.sid(19), 'delivered');
reset role;
select tests.as_user(981);
set role authenticated;
select public.cancel_order(tests.sid(18), 'غلط', true);
select public.refund_order(tests.sid(19), 'شكوى');
reset role;
select tests.ok(tests.paid_sum(tests.sid(18)) = 0 and tests.paid_sum(tests.sid(19)) = 0 and (select total_paid from public.customers c, g where c.tenant_id = t and plate = 'خصم1') = 0, 'خصم ثم إلغاء ومرتجع: رجع اللي اتدفع فعلاً بس');

-- ---------- 5) تعديل الطلب ----------
select tests.as_user(982);
set role authenticated;
select tests.place(30, jsonb_build_array(tests.line(burger, 2, 'كبير'), tests.line(water, 1))) from g;
reset role;
update public.products set price = 22 where id = (select burger from g);
select tests.as_user(982);
set role authenticated;
select public.edit_order(tests.sid(30), jsonb_build_array(tests.line(burger, 1, 'عادي') || jsonb_build_object('id', tests.sid(9002)))) from g;
select tests.ok((tests.ord(30)).total = 2 * 23 + 2 + 22, 'القديم بسعره والجديد بسعر دلوقتي');
select public.edit_order(tests.sid(30), jsonb_build_array(tests.line(burger, 1, 'عادي') || jsonb_build_object('id', tests.sid(9002)))) from g;
select tests.ok((tests.ord(30)).total = 70, 'نفس الإضافة اتبعتت مرتين: مرة واحدة');
select tests.ok((select added_at is not null from public.order_items where id = tests.sid(9002)), 'المطبخ يعرف الجديد');
select public.edit_order(tests.sid(30), jsonb_build_array(jsonb_build_object('item_id', tests.item(30, 'ماء'), 'qty', 0)));
select tests.ok((tests.ord(30)).total = 68 and (select not wasted and name = 'ماء' from public.order_removals where order_id = tests.sid(30)), 'شيل قبل التجهيز: من غير سبب ومن غير هدر، والمطبخ يشوفه مشطوب');
select tests.ok(tests.salert('item_removed') = 0, 'ومن غير تنبيه');
select public.advance_order(tests.sid(30), 'preparing');
select tests.throws_like($$select public.edit_order(tests.sid(30), jsonb_build_array(jsonb_build_object('item_id', tests.item(30, 'برجر'), 'qty', 1)))$$, 'reason_required', 'بعد التجهيز لازم سبب');
reset role;
create temp table waste0 as select 0::numeric w;
grant all on waste0 to authenticated;
select tests.as_user(980);
set role authenticated;
update waste0 set w = (select (public.profit_report(t, current_date - 1, current_date + 1) ->> 'waste')::numeric from g);
reset role;
select tests.as_user(982);
set role authenticated;
select public.edit_order(tests.sid(30), jsonb_build_array(jsonb_build_object('item_id', tests.item(30, 'برجر'), 'qty', 1)), 'العميل غيّر رأيه');
select tests.ok((tests.ord(30)).total = 45 and tests.salert('item_removed', 'العميل غيّر رأيه') = 1, 'شيل بعد التجهيز: تنبيه بالسبب');
select public.edit_order(tests.sid(30), jsonb_build_array(jsonb_build_object('item_id', tests.item(30, 'برجر'), 'qty', 1)), 'العميل غيّر رأيه');
select tests.ok(tests.cnt('select 1 from public.order_removals where order_id = tests.sid(30)') = 2, 'دوستين = شيل مرة واحدة');
reset role;
select tests.as_user(980);
set role authenticated;
select tests.ok((select (public.profit_report(t, current_date - 1, current_date + 1) ->> 'waste')::numeric from g) = (select w + 9 from waste0), 'تكلفة اللي اتشال بعد التجهيز هدر');
reset role;
select tests.as_user(982);
set role authenticated;
select public.advance_order(tests.sid(30), 'ready');
select public.edit_order(tests.sid(30), jsonb_build_array(tests.line(water, 1) || jsonb_build_object('id', tests.sid(9003)))) from g;
select tests.ok((tests.ord(30)).status = 'preparing', 'صنف جديد على طلب جاهز: يرجع للمطبخ');
select public.advance_order(tests.sid(30), 'ready');
select tests.throws_like($$select public.advance_order(tests.sid(30), 'preparing')$$, 'invalid_transition', 'ومن غير تعديل ما يرجعش');
select tests.throws_like($$select public.edit_order(tests.sid(30), jsonb_build_array(jsonb_build_object('item_id', tests.item(1, 'برجر'), 'qty', 0)), 'x')$$, 'invalid_item', 'سطر من طلب تاني مرفوض');
select tests.throws_like($$select public.edit_order(tests.sid(10), jsonb_build_array(jsonb_build_object('item_id', tests.item(10, 'كرك'), 'qty', 0)))$$, 'empty_order', 'شيل كل الأصناف = إلغاء، مش تعديل');
-- شيل صنف بعد القبض
select tests.throws_like($$select public.edit_order(tests.sid(11), jsonb_build_array(jsonb_build_object('item_id', tests.item(11, 'برجر'), 'qty', 0)), 'x')$$, 'already_paid', 'شيل صنف بعد القبض مرفوض');
-- الكاشير شايف الإجمالي القديم وجهاز تاني عدّل
select tests.throws_like($$select public.pay_order(tests.sid(30), '[{"method": "cash", "amount": 45}]')$$, 'payment_mismatch', 'دفع بإجمالي قديم بعد التعديل: مرفوض');
-- تقسيم 3 طرق
select public.pay_order(tests.sid(30), jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 20), jsonb_build_object('method', 'card', 'amount', 17), jsonb_build_object('method', 'transfer', 'amount', 10, 'bank_account_id', bank))) from g;
select tests.ok(tests.pays('order_id = tests.sid(30)') = 3, 'تقسيم 3 طرق');
reset role;
do $$ begin
  perform tests.as_user(983);
  set local role authenticated;
  perform tests.throws_like($q$select public.edit_order(tests.sid(1), '[]')$q$, 'forbidden', 'المطبخ ما يعدّلش الطلب');
  perform tests.throws_like($q$select public.discount_order(tests.sid(1), '{"kind": "percent", "value": 5, "reason": "x"}')$q$, 'forbidden', 'ولا يعمل خصم');
  reset role;
  perform tests.as_user(985);
  set local role authenticated;
  perform tests.throws_like($q$select public.edit_order(tests.sid(1), '[]')$q$, 'forbidden', 'مالك تاني ما يعدّلش');
  perform tests.throws_like($q$select public.discount_order(tests.sid(1), '{"kind": "percent", "value": 5, "reason": "x"}')$q$, 'forbidden', 'ولا يخصم');
  perform tests.ok(tests.cnt('select 1 from public.order_removals') + tests.cnt('select 1 from public.order_discounts') + tests.cnt('select 1 from public.discount_approvals') = 0
    and tests.cnt('select x.option_id from public.order_item_options x where x.tenant_id = (select t from g)') = 0, 'ولا يشوف خصومات وتعديلات غيره');
  reset role;
end $$;
select tests.throws_like('update public.order_discounts set amount = 0', 'immutable', 'الخصم ما بيتعدّلش حتى من جوه');
select tests.throws_like('delete from public.order_removals', 'immutable', 'والمشطوب ما بيتمسحش');
select tests.throws_like('update public.orders set total = total - 1, discount_amount = discount_amount + 1 where id = tests.sid(30)', 'immutable_field', 'إجمالي طلب مدفوع ما بيتغيرش حتى من جوه');

-- ---------- المراجعة المستقلة ----------
-- كل واحد بمندوب جديد عشان نسبته تبدأ من صفر
select tests.as_user(984);
set role authenticated;
select tests.place(50, jsonb_build_array(tests.line(cheap, 1)), '{"discount": {"kind": "percent", "value": 10, "reason": "x"}}') from g;
select tests.ok(tests.salert('many_discounts', '101.00') = 0, 'خصم ريال: من غير تنبيه');
select public.edit_order(tests.sid(50), jsonb_build_array(tests.line(burger, 50, 'عادي') || jsonb_build_object('id', tests.sid(9010)))) from g;
select tests.ok(tests.salert('many_discounts', '"amount": 1') = 1, 'كبّر الخصم بتعديل الطلب: المالك عرف');
select tests.throws_like($$select public.pay_order(tests.sid(50), '[{"method": "cash"}]')$$, 'payment_mismatch', 'شاشة قديمة تدفع طلب اتعدّل من غير ما تقول المبلغ: مرفوض');
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"offline": true, "discount": {"kind": "percent", "value": 11, "reason": "x"}}') from g$$, 'discount_needs_manager', 'بدون نت وفوق أي حد كان ساري: مرفوض');
reset role;
select tests.as_user(980);
set role authenticated;
select public.set_alert_rules(t, '{"discount_limit": 5}') from g;
reset role;
select tests.as_user(984);
set role authenticated;
select tests.place(51, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"offline": true, "discount": {"kind": "percent", "value": 10, "reason": "x"}}') from g;
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 10, "reason": "x"}}') from g$$, 'discount_needs_manager', 'الحد نزل: البيع القديم بدون نت اتقبل، والجديد لأ');
reset role;
-- طلب وهمي كبير يخبّي نسبة الخصم
delete from public.alerts where kind = 'many_discounts';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000986', 's6@test');
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id) select t, '00000000-0000-0000-0000-000000000986', 'مندوب 3', 'runner', k from g;
select tests.as_user(986);
set role authenticated;
select tests.place(52, jsonb_build_array(tests.line(burger, 99, 'عادي'))) from g;
select tests.place(53, jsonb_build_array(tests.line(burger, 1, 'عادي')), :'cash') from g;
select tests.place(54, jsonb_build_array(tests.line(burger, 20, 'عادي')), '{"discount": {"kind": "percent", "value": 5, "reason": "x"}}') from g;
select tests.ok(tests.salert('many_discounts') = 0, 'خصم 5% بالظبط: من غير تنبيه');
select public.edit_order(tests.sid(54), jsonb_build_array(tests.line(burger, 1, 'عادي') || jsonb_build_object('id', tests.sid(9011)))) from g;
reset role;
select tests.approve(55, 'percent', 50, 40, 986);
select tests.as_user(986);
set role authenticated;
select tests.place(55, jsonb_build_array(tests.line(burger, 3, 'عادي')), '{"discount": {"kind": "percent", "value": 50, "reason": "x"}}') from g;
select tests.ok(tests.salert('many_discounts') = 1, 'طلب كبير ما اندفعش ما يخبّيش نسبة الخصم');
reset role;
-- الموافقة بتموت: قديمة، أو المدير اتوقف
select tests.approve(56, 'percent', 100, 100, 986);
update public.discount_approvals set at = now() - interval '25 hours' where order_id = tests.sid(56);
select tests.as_user(986);
set role authenticated;
select tests.throws_like($$select tests.place(56, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 100, "reason": "x"}}') from g$$, 'discount_needs_manager', 'موافقة امبارح ما تنفعش');
reset role;
select tests.approve(56, 'percent', 100, 100, 986);
update public.memberships set active = false where user_id = '00000000-0000-0000-0000-000000000981';
select tests.as_user(986);
set role authenticated;
select tests.throws_like($$select tests.place(56, jsonb_build_array(tests.line(burger, 1, 'عادي')), '{"discount": {"kind": "percent", "value": 100, "reason": "x"}}') from g$$, 'discount_needs_manager', 'موافقة مدير اتوقف ما تنفعش');
reset role;
update public.memberships set active = true where user_id = '00000000-0000-0000-0000-000000000981';
-- خصم 99% وبعدين الباقي هللات
insert into public.products (tenant_id, name, price) select t, 'كيس', 0.40 from g;
select tests.approve(57, 'percent', 99, 40, 986);
select tests.as_user(986);
set role authenticated;
select tests.place(57, jsonb_build_array(tests.line(burger, 1, 'عادي'), tests.line((select id from public.products where tenant_id = t and name = 'كيس'), 1)), '{"discount": {"kind": "percent", "value": 99, "reason": "x"}}') from g;
select public.edit_order(tests.sid(57), jsonb_build_array(jsonb_build_object('item_id', tests.item(57, 'برجر'), 'qty', 0)));
select tests.ok((tests.ord(57)).total = 0.01, 'طلب مش مجاني ما يوصلش صفر بالتقريب');
reset role;
-- ساعة جهاز قديمة تلف حوالين «خلص»
select tests.as_user(983);
set role authenticated;
select public.set_sold_out(water, true) from g;
reset role;
select tests.as_user(982);
set role authenticated;
select tests.throws_like($$select tests.place(90, jsonb_build_array(tests.line(water, 1)), jsonb_build_object('device_created_at', now() - interval '23 hours 50 minutes')) from g$$, 'sold_out', 'وقت جهاز قديم والنت شغال: لسه مرفوض');
reset role;
select tests.as_user(983);
set role authenticated;
select public.set_sold_out(water, false) from g;
reset role;
select tests.ok((select sugar = 'extra' from public.order_items where order_id = tests.sid(200) and name = 'لاتيه'), 'شاشة مطبخ قديمة لسه بتشوف السكر');

-- التقرير
select tests.as_user(980);
set role authenticated;
select tests.ok((public.profit_report(t, current_date - 1, current_date + 1) ->> 'discounts')::numeric
  = (select sum(discount_amount) from public.orders where tenant_id = t and payment_status = 'paid'), 'الخصومات سطر لوحده في التقرير') from g;
select tests.ok((select sum((x ->> 'revenue')::numeric) from g, jsonb_array_elements(public.profit_report(t, current_date - 1, current_date + 1) -> 'top_products') x)
  = (select sum(total) from public.orders, g where tenant_id = t and payment_status = 'paid'), 'مبيعات الأصناف بعد الخصم = المبيعات');
select public.close_shift((select id from public.shifts where closed_at is null and tenant_id = t), 40, null) from g;
reset role;

-- ---------- 6) الفاتورة مع الخصم والاختيارات ----------
select set_config('request.jwt.claims', '{}', false);
update public.tenants set vat_number = '310000000000003' where slug = 'sell-a';
set role service_role;
select public.einvoice_save_link(t, tests.link_json('sandbox')) from g;
select public.einvoice_save_keys(t, (public.einvoice_credentials(t) ->> 'unitId')::uuid, 'v1.aa.bb.cc') from g;
select public.einvoice_set_state(t, 'active') from g;
reset role;
select tests.as_user(981);
set role authenticated;
select tests.place(40, jsonb_build_array(tests.line(burger, 3, 'كبير', 'جبن زيادة'), tests.line(cheap, 1), tests.line(cheap, 2)), '{"discount": {"kind": "percent", "value": 10, "reason": "x"}, "paid": true, "payment_method": "card"}') from g;
select public.issue_invoice(tests.sid(40));
select tests.place(41, jsonb_build_array(tests.line(water, 1)), '{"discount": {"kind": "percent", "value": 100, "reason": "x"}}') from g;
select public.issue_invoice(tests.sid(41));
reset role;
create temp table doc as select app.einvoice_payload(q.id) j from public.einvoice_queue q join g on g.t = q.tenant_id;
select tests.ok((select count(*) from doc) = 1, 'الطلب المجاني ما يدخلش الطابور');
select tests.ok((select (select sum((l ->> 'net')::numeric) from jsonb_array_elements(j -> 'lines') l) = (j ->> 'net')::numeric and (j ->> 'net')::numeric + (j ->> 'vat')::numeric = (j ->> 'total')::numeric
  and (j ->> 'total')::numeric = (tests.ord(40)).total and j -> 'lines' @> '[{"name": "برجر (كبير، جبن زيادة)"}]' from doc), 'خصم 10% لعربة مربوطة: المستند متساوي بالهللة واسم البند باختياراته');

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة: ' || coalesce((select string_agg(rule || ' ' || detail, '، ') from tests.check_invariants()), ''));
\o
\echo ALL SELLING TESTS PASSED
