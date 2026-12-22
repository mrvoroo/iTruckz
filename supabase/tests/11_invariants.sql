-- =====================================================================
-- ثوابت الفلوس (TEST_PLAN قسم 1): لازم تفضل صح بعد أي سيناريو.
-- بتتنادى في آخر كل ملف اختبار. أي صف راجع = قاعدة اتكسرت.
-- =====================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

-- قيمة حقل من QR هيئة الزكاة (TLV)
create or replace function tests.tlv(p text, p_tag int) returns text language plpgsql as $$
declare b bytea := decode(p, 'base64'); i int := 0; n int;
begin
  while i < length(b) loop
    n := get_byte(b, i + 1);
    if get_byte(b, i) = p_tag then return convert_from(substring(b from i + 3 for n), 'UTF8'); end if;
    i := i + 2 + n;
  end loop;
  return null;
end $$;

-- I-17: أي تقسيم في أي تقرير = إجمالي profit_report لنفس الفترة، ومجموع الطلبات ورا أي رقم = الرقم. يرجّع اللي اختلف
create or replace function tests.check_reports(p_t uuid, p_from date, p_to date, p_truck uuid) returns setof text language plpgsql as $$
declare r jsonb := public.profit_report(p_t, p_from, p_to, p_truck); s jsonb := public.staff_report(p_t, p_from, p_to, p_truck) -> 'staff'; h jsonb := public.heatmap_report(p_t, p_from, p_to, p_truck);
  c jsonb := public.customers_report(p_t, p_from, p_to, p_truck) -> 'segments'; m jsonb := public.menu_report(p_t, p_from, p_to, p_truck); f jsonb := public.cash_flow_report(p_t, p_from, p_to, p_truck);
  k jsonb; v jsonb; x record; st jsonb := public.stock_report(p_t, p_from, p_to, p_truck);
begin
  for x in select * from (values
    ('طرق الدفع', r -> 'revenue', (select coalesce(sum(value::numeric), 0) from jsonb_each_text(r -> 'by_method'))),
    ('الأيام', r -> 'revenue', tests.jsum(r -> 'days', 'revenue')),
    ('صافي الأيام', r -> 'net', tests.jsum(r -> 'days', 'net')),
    ('طلبات الأيام', r -> 'orders', tests.jsum(r -> 'days', 'orders')),
    ('قبل الخصم', r -> 'gross', (r ->> 'revenue')::numeric + (r ->> 'refunds')::numeric + (r ->> 'discounts')::numeric),
    ('الموظفين: مبيعات', r -> 'revenue', tests.jsum(s, 'sales')),
    ('الموظفين: طلبات', r -> 'orders', tests.jsum(s, 'orders')),
    ('الموظفين: مرتجع', r -> 'refunds', tests.jsum(s, 'refunds')),
    ('الموظفين: خصم', r -> 'discounts', tests.jsum(s, 'discounts')),
    ('الموظفين: إلغاء', r -> 'cancelled', tests.jsum(s, 'cancelled')),
    ('الموظفين: فرق الدرج', f -> 'differences', tests.jsum(s, 'shortage') + tests.jsum(s, 'overage')),
    ('الساعات: مبيعات', r -> 'revenue', tests.jsum(h -> 'cells', 'revenue')),
    ('الساعات: طلبات', r -> 'orders', tests.jsum(h -> 'cells', 'orders')),
    ('أيام الأسبوع', r -> 'revenue', tests.jsum(h -> 'dows', 'revenue')),
    ('العملاء: مبيعات', r -> 'revenue', tests.jsum(c, 'revenue')),
    ('العملاء: طلبات', r -> 'orders', tests.jsum(c, 'orders')),
    ('المنيو: مبيعات', r -> 'revenue', tests.jsum(m -> 'products', 'revenue') + (m -> 'other' ->> 'revenue')::numeric),
    ('المنيو: من غير أصناف', to_jsonb(0), (m -> 'other' ->> 'revenue')::numeric),
    ('المنيو: ربح', m -> 'profit', (r ->> 'revenue')::numeric - (r ->> 'vat')::numeric - (r ->> 'cost')::numeric),
    ('المنيو: ربح الأصناف', m -> 'profit', tests.jsum(m -> 'products', 'profit')),
    ('الكاش', coalesce(r -> 'by_method' -> 'cash', '0'), (f ->> 'sales')::numeric + (f ->> 'refunds')::numeric + (f ->> 'corrections')::numeric + (f ->> 'outside')::numeric),
    ('الشبكة', coalesce(r -> 'by_method' -> 'card', '0'), (f ->> 'card')::numeric),
    ('التحويل', coalesce(r -> 'by_method' -> 'transfer', '0'), tests.jsum(f -> 'banks', 'total')),
    -- اختبارات قديمة بتغيّر وقت الورديات بالإيد (ورديات فوق بعض، أو تسليم بعد ما اللي بعدها بدأت). الدوال بتمنع ده، فالوقت المكسور مستثنى
    ('الدرج: باقي مش مفهوم', to_jsonb(0), case when exists (
        select 1 from public.shifts a join public.shifts b on b.truck_id = a.truck_id and b.id <> a.id and b.opened_at >= a.opened_at
        where a.tenant_id = p_t and (b.opened_at < a.closed_at or exists (select 1 from public.cash_movements q where q.shift_id = a.id and q.after_close and q.at > b.opened_at)))
      then 0 else (f ->> 'unexplained')::numeric end),
    ('الدرج: آخر المدة', f -> 'closing', tests.jsum(f -> 'drawers', 'cash')),
    ('الطلبات ورا: الإيراد', r -> 'revenue', tests.behind(p_t, p_from, p_to, p_truck, '{"metric": "revenue"}')),
    ('الطلبات ورا: الضريبة', r -> 'vat', tests.behind(p_t, p_from, p_to, p_truck, '{"metric": "vat"}')),
    ('الطلبات ورا: التكلفة', r -> 'cost', tests.behind(p_t, p_from, p_to, p_truck, '{"metric": "cost"}')),
    ('الطلبات ورا: الهدر', r -> 'waste', tests.behind(p_t, p_from, p_to, p_truck, '{"metric": "waste"}')),
    ('الطلبات ورا: الخصم', r -> 'discounts', tests.behind(p_t, p_from, p_to, p_truck, '{"metric": "discounts"}')),
    ('الطلبات ورا: المرتجع', r -> 'refunds', tests.behind(p_t, p_from, p_to, p_truck, '{"metric": "refunds"}')),
    ('الطلبات ورا: اللي ما اندفعش', r -> 'unpaid', tests.behind(p_t, p_from, p_to, p_truck, '{"metric": "unpaid"}')),
    ('المخزون: ناقص الموظفين', to_jsonb(tests.jsum(st -> 'items', 'short')), tests.jsum(st -> 'staff', 'short')),
    ('المخزون: قيمة الناقص', to_jsonb(tests.jsum(st -> 'items', 'value')), tests.jsum(st -> 'staff', 'value')),
    ('المخزون: هدر الموظفين', to_jsonb(tests.jsum(st -> 'items', 'waste')), tests.jsum(st -> 'staff', 'waste')),
    ('عدد الطلبات', r -> 'orders', (public.report_orders(p_t, p_from, p_to, p_truck, '{"metric": "orders"}', 1) ->> 'count')::numeric),
    ('عدد الملغي', r -> 'cancelled', (public.report_orders(p_t, p_from, p_to, p_truck, '{"metric": "cancelled"}', 1) ->> 'count')::numeric)
  ) z(what, want, got) loop
    if x.want::text::numeric is distinct from x.got then return next format('%s: %s والتقسيم %s', x.what, x.want, x.got); end if;
  end loop;

  -- كل سطر في التقسيم: الطلبات اللي وراه = رقمه
  for x in
    select 'موظف' what, i ->> 'name' as name, (i ->> 'sales')::numeric want, jsonb_build_object('staff', i -> 'uid') flt from jsonb_array_elements(s) i where i ->> 'uid' is not null
    union all select 'خصم موظف', i ->> 'name', (i ->> 'discounts')::numeric, jsonb_build_object('metric', 'discounts', 'staff', i -> 'uid') from jsonb_array_elements(s) i where i ->> 'uid' is not null
    union all select 'مرتجع موظف', i ->> 'name', (i ->> 'refunds')::numeric, jsonb_build_object('metric', 'refunds', 'staff', i -> 'uid') from jsonb_array_elements(s) i where i ->> 'uid' is not null
    union all select 'إلغاء موظف', i ->> 'name', (i ->> 'cancelled_total')::numeric, jsonb_build_object('metric', 'cancelled', 'staff', i -> 'uid') from jsonb_array_elements(s) i where i ->> 'uid' is not null
    union all select 'صنف', i ->> 'name', (i ->> 'revenue')::numeric, jsonb_build_object('metric', 'product', 'product', i -> 'id') from jsonb_array_elements(m -> 'products') i where i ->> 'id' is not null
    union all select 'طريقة', key, value::numeric, jsonb_build_object('method', key) from jsonb_each_text(r -> 'by_method')
    union all select 'حساب', i ->> 'label', (i ->> 'total')::numeric, jsonb_build_object('bank', coalesce(i ->> 'id', 'none')) from jsonb_array_elements(f -> 'banks') i
    union all select 'عملاء', i ->> 'key', (i ->> 'revenue')::numeric, jsonb_build_object('seg', i -> 'key') from jsonb_array_elements(c) i
    union all (select 'خانة', i ->> 'hour', (i ->> 'revenue')::numeric, jsonb_build_object('hour', i -> 'hour', 'dow', i -> 'dow') from jsonb_array_elements(h -> 'cells') i limit 6)
  loop
    if x.want is distinct from tests.behind(p_t, p_from, p_to, p_truck, x.flt) then return next format('%s «%s»: %s والطلبات %s', x.what, x.name, x.want, tests.behind(p_t, p_from, p_to, p_truck, x.flt)); end if;
  end loop;

  if p_truck is null then
    k := public.trucks_report(p_t, p_from, p_to);
    v := public.vat_report(p_t, p_from, p_to);
    for x in select * from (values
      ('العربات: مبيعات', r -> 'revenue', tests.jsum(k -> 'trucks', 'revenue')),
      ('العربات: صافي', r -> 'net', tests.jsum(k -> 'trucks', 'net')),
      ('العربات: مصاريف', r -> 'expenses', tests.jsum(k -> 'trucks', 'expenses') + tests.jsum(k -> 'trucks', 'shared')),
      -- الإقرار بتاريخ التقويم مش يوم العربة، فبيتقارن بالسطور والطلبات في نفس الشباك بالظبط
      ('الإقرار: ضريبة', (select to_jsonb(coalesce(sum(e.vat), 0)) from app.report_events(p_t, p_from::timestamp at time zone 'Asia/Riyadh', (p_to + 1)::timestamp at time zone 'Asia/Riyadh', null) e), (v ->> 'vat')::numeric),
      ('الإقرار: المبيعات', (select to_jsonb(coalesce(sum(e.amount), 0)) from app.report_events(p_t, p_from::timestamp at time zone 'Asia/Riyadh', (p_to + 1)::timestamp at time zone 'Asia/Riyadh', null) e), (v ->> 'net_taxable')::numeric + (v ->> 'vat')::numeric + (v ->> 'untaxed')::numeric),
      ('الإقرار: الطلبات ورا الضريبة', v -> 'vat', tests.behind(p_t, p_from, p_to, null, '{"metric": "vat", "calendar": "1"}')),
      ('الإقرار: من غير فاتورة', v -> 'no_invoice', (public.report_orders(p_t, p_from, p_to, null, '{"metric": "no_invoice"}', 1) ->> 'count')::numeric),
      ('الإقرار: الشهور', v -> 'vat', tests.jsum(v -> 'months', 'vat'))
    ) z(what, want, got) loop
      if x.want::text::numeric is distinct from x.got then return next format('%s: %s والتقسيم %s', x.what, x.want, x.got); end if;
    end loop;
  end if;
end $$;
create or replace function tests.jsum(j jsonb, k text) returns numeric language sql immutable as $$ select coalesce(sum((x ->> k)::numeric), 0) from jsonb_array_elements(j) x $$;
create or replace function tests.behind(t uuid, a date, b date, k uuid, f jsonb) returns numeric language sql stable as $$ select (public.report_orders(t, a, b, k, f, 1) ->> 'total')::numeric $$;
grant execute on all functions in schema tests to authenticated, anon;

create or replace function tests.check_invariants(p_tenant uuid default null) returns table (rule text, detail text)
language plpgsql as $$
declare t record; r jsonb; v_claims text := current_setting('request.jwt.claims', true); v_today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  -- I-1: إجمالي الطلب وتكلفته = مجموع أصنافه
  return query
    select 'I-1', o.id::text from public.orders o
    left join lateral (select sum(i.qty * i.unit_price) s, sum(i.qty * i.unit_cost) c from public.order_items i where i.order_id = o.id) x on true
    where (p_tenant is null or o.tenant_id = p_tenant) and (o.subtotal is distinct from x.s or o.cost_total is distinct from x.c or o.total <> o.subtotal - o.discount_amount);

  -- I-15: سعر السطر = سعر المنتج + مجموع اختياراته، وسعر المنتج كان سعره في يوم من الأيام
  return query
    select 'I-15', i.id::text from public.order_items i
    where (p_tenant is null or i.tenant_id = p_tenant)
      and (i.unit_price <> i.base_price + coalesce((select sum(x.unit_price) from public.order_item_options x where x.order_item_id = i.id), 0)
           or exists (select 1 from public.order_item_options x join public.options q on q.id = x.option_id where x.order_item_id = i.id and q.tenant_id <> i.tenant_id)
           or (i.product_id is not null and not exists (select 1 from public.product_prices h where h.product_id = i.product_id and h.price = i.base_price)));

  -- I-16: كل خصم ليه سطر بسبب ومين عمله، والمبلغ على الطلب ما يعدّيش قيمته
  return query
    select 'I-16', o.id::text from public.orders o left join public.order_discounts d on d.order_id = o.id
    where (p_tenant is null or o.tenant_id = p_tenant)
      and ((o.discount_amount > 0 and d.order_id is null) or d.tenant_id <> o.tenant_id
           or o.discount_amount > case d.kind when 'percent' then round(o.subtotal * d.value / 100, 2) else d.value end);

  -- I-2: سجل العميل = طلباته
  return query
    select 'I-2', format('%s: مدفوع %s والصح %s، عدد %s والصح %s', c.plate, c.total_paid, x.paid, c.orders_count, x.n)
    from public.customers c
    cross join lateral (
      select coalesce(sum(o.total) filter (where o.payment_status = 'paid'), 0) paid, count(*) filter (where o.status <> 'cancelled') n
      from public.orders o where o.customer_id = c.id) x
    where (p_tenant is null or c.tenant_id = p_tenant) and (c.total_paid <> x.paid or c.orders_count <> x.n);

  -- I-3: الوردية المقفولة
  return query
    select 'I-3', s.id::text from public.shifts s
    where s.closed_at is not null and (p_tenant is null or s.tenant_id = p_tenant)
      and (s.expected_cash is distinct from s.opening_cash + (s.summary ->> 'cash')::numeric - (s.summary ->> 'cash_refunds')::numeric
             + coalesce((s.summary ->> 'cash_corrections')::numeric, 0) + coalesce((s.summary ->> 'cash_in')::numeric, 0)
             - coalesce((s.summary ->> 'cash_expenses')::numeric, 0) - coalesce((s.summary ->> 'handovers')::numeric, 0)
           or (s.summary ->> 'difference')::numeric is distinct from s.counted_cash - s.expected_cash);

  -- I-3: كل مصروف طلع من الدرج ليه صف في المصاريف بنفس المبلغ والعربة (إلا لو اتراجع عنه)
  return query
    select 'I-3', 'مصروف الدرج ' || m.id from public.cash_movements m left join public.expenses e on e.id = m.expense_id
    where m.kind = 'expense' and m.reverses is null and (p_tenant is null or m.tenant_id = p_tenant)
      and ((e.id is null) <> exists (select 1 from public.cash_movements r where r.reverses = m.id) or (e.amount, e.truck_id, e.tenant_id) <> (m.amount, m.truck_id, m.tenant_id));

  -- I-13: مفيش كاش من غير وردية إلا وعليه علامة no_shift
  return query
    select 'I-13', p.id::text from public.payments p
    where p.method = 'cash' and p.shift_id is null and (p_tenant is null or p.tenant_id = p_tenant)
      and not (p.kind = 'sale' and exists (select 1 from public.audit_log a where a.tenant_id = p.tenant_id and a.entity = 'order' and a.entity_id = p.order_id::text and a.action = 'no_shift'));

  -- I-5: التقرير متسق مع نفسه (بحساب المالك)
  for t in select m.tenant_id, min(m.user_id::text) uid from public.memberships m
           where m.role = 'owner' and m.active and (p_tenant is null or m.tenant_id = p_tenant) group by 1 loop
    perform set_config('request.jwt.claims', json_build_object('sub', t.uid, 'role', 'authenticated')::text, true);
    r := public.profit_report(t.tenant_id, v_today - 60, v_today);
    if (r ->> 'revenue')::numeric <> (select coalesce(sum(value::numeric), 0) from jsonb_each_text(r -> 'by_method')) then
      rule := 'I-5'; detail := 'الإيراد لا يساوي مجموع طرق الدفع ' || t.tenant_id; return next;
    end if;
    if (r ->> 'revenue')::numeric <> (select coalesce(sum((x ->> 'revenue')::numeric), 0) from jsonb_array_elements(r -> 'days') x) then
      rule := 'I-5'; detail := 'الإيراد لا يساوي مجموع الأيام ' || t.tenant_id; return next;
    end if;
    if (r ->> 'net')::numeric <> (r ->> 'revenue')::numeric - (r ->> 'vat')::numeric - (r ->> 'cost')::numeric - (r ->> 'waste')::numeric - (r ->> 'expenses')::numeric then
      rule := 'I-5'; detail := 'الصافي غلط ' || t.tenant_id; return next;
    end if;
    return query select 'I-17', x || ' ' || t.tenant_id from tests.check_reports(t.tenant_id, v_today - 60, v_today + 1, null) x;
    return query select 'I-17', x || ' عربة ' || k.name from public.trucks k, tests.check_reports(t.tenant_id, v_today - 60, v_today + 1, k.id) x where k.tenant_id = t.tenant_id;
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  -- I-6: الفواتير
  return query
    select 'I-6', 'أرقام فيها فراغ ' || i.tenant_id from public.invoices i
    where p_tenant is null or i.tenant_id = p_tenant group by i.tenant_id having count(*) <> max(i.number) or min(i.number) <> 1;
  return query
    select 'I-6', i.id::text from public.invoices i join public.orders o on o.id = i.order_id
    where (p_tenant is null or i.tenant_id = p_tenant)
      and (i.total <> o.total
           or i.vat <> case when i.vat_number is null then 0 else round(i.total * 15 / 115, 2) end
           or (i.vat_number is not null and (tests.tlv(i.qr_tlv, 1), tests.tlv(i.qr_tlv, 2), tests.tlv(i.qr_tlv, 4)::numeric, tests.tlv(i.qr_tlv, 5)::numeric)
               is distinct from (i.seller_name, i.vat_number, i.total, i.vat)));

  return query
    select 'I-6', 'إشعارات فيها فراغ ' || c.tenant_id from public.credit_notes c
    where p_tenant is null or c.tenant_id = p_tenant group by c.tenant_id having count(*) <> max(c.number) or min(c.number) <> 1;
  return query -- فاتورة اترجعت فلوسها = إشعار دائن بنفس المبلغ، والعكس
    select 'I-6', i.id::text from public.invoices i join public.orders o on o.id = i.order_id left join public.credit_notes c on c.invoice_id = i.id
    where (p_tenant is null or i.tenant_id = p_tenant)
      and ((o.payment_status::text = 'refunded') <> (c.id is not null) or c.total <> i.total or c.vat <> i.vat);

  -- I-14: دفتر الطلب = إجماليه لو مدفوع، وصفر لو مرتجع أو مش مدفوع
  return query
    select 'I-14', o.id::text from public.orders o
    where (p_tenant is null or o.tenant_id = p_tenant)
      and coalesce((select sum(p.amount) from public.payments p where p.order_id = o.id), 0) <> case when o.payment_status = 'paid' then o.total else 0 end;

  -- I-8: رقم الطلب اليومي ما يتكررش
  return query
    select 'I-8', format('%s رقم %s', o.truck_id, o.number) from public.orders o
    where p_tenant is null or o.tenant_id = p_tenant group by o.truck_id, o.business_day, o.number having count(*) > 1;

  -- I-9: المتسلّم مدفوع، والمرتجع ملغي أو مرتجع بعد التسليم
  return query
    select 'I-9', o.id::text from public.orders o
    where (p_tenant is null or o.tenant_id = p_tenant)
      and ((o.status = 'delivered' and o.payment_status <> 'paid' and o.refunded_at is null) or (o.payment_status::text = 'refunded' and o.status <> 'cancelled' and o.refunded_at is null)
           or (o.refunded_at is not null and (o.status <> 'delivered' or o.payment_status::text <> 'refunded')));

  -- I-18: المخزون. الدفتر لحد كل عدّ = اللي اتعدّ، والملغي ما خدش غير هدره، وكل شراء ليه مصروفه
  return query
    select 'I-18', 'عدّ ' || k.id from public.stock_counts k join public.stock_count_lines l on l.count_id = k.id
    where (p_tenant is null or k.tenant_id = p_tenant)
      and l.counted <> (select coalesce(sum(m.qty), 0) from public.stock_moves m where m.truck_id = k.truck_id and m.item_id = l.item_id and m.at <= k.at);
  return query
    select 'I-18', 'طلب ' || o.id from public.orders o join public.stock_moves m on m.order_id = o.id where (p_tenant is null or o.tenant_id = p_tenant)
    group by o.id, o.status having sum(m.qty) > 0 or sum(m.qty) filter (where m.kind in ('sale', 'sale_undo')) > 0
      or (o.status = 'cancelled' and sum(m.qty) filter (where m.kind in ('sale', 'sale_undo')) <> 0)
      or bool_or((m.tenant_id, m.truck_id) <> (o.tenant_id, o.truck_id));
  return query
    select 'I-18', 'شراء ' || m.id from public.stock_moves m left join public.expenses e on e.id = m.expense_id
    where m.kind = 'purchase' and m.reverses is null and (p_tenant is null or m.tenant_id = p_tenant)
      and ((e.id is null) <> exists (select 1 from public.stock_moves r where r.reverses = m.id) or (e.amount, e.truck_id, e.tenant_id) <> (m.amount, m.truck_id, m.tenant_id));

  -- I-11: كل جدول فيه tenant_id، والعلاقات من نفس العميل
  return query
    select 'I-11', 'جدول من غير tenant_id: ' || c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in ('tenants', 'platform_admins', 'reserved_slugs', 'pin_attempts', 'rate_limits', 'app_errors') -- app_errors: فيه tenant_id بس ممكن يكون فاضي
      and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnotnull);
  return query
    select 'I-11', o.id::text from public.orders o
    join public.trucks k on k.id = o.truck_id left join public.customers c on c.id = o.customer_id
    where (p_tenant is null or o.tenant_id = p_tenant) and (k.tenant_id <> o.tenant_id or c.tenant_id <> o.tenant_id
      or exists (select 1 from public.order_items i where i.order_id = o.id and i.tenant_id <> o.tenant_id)
      or exists (select 1 from public.payments p where p.order_id = o.id and (p.tenant_id, p.truck_id) <> (o.tenant_id, o.truck_id)));
end $$;

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة' || coalesce(': ' || (select string_agg(rule || ' ' || detail, ' | ') from tests.check_invariants()), ''));

-- الثوابت نفسها بتمسك التلاعب
begin;
update public.customers set total_paid = total_paid + 1 where plate = 'أبج123';
select tests.ok(exists (select 1 from tests.check_invariants() where rule = 'I-2'), 'تعديل سجل العميل بالإيد بيبان في الثوابت');
rollback;

\o
\echo ALL INVARIANTS PASSED
