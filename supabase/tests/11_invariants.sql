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

  -- I-11: كل جدول فيه tenant_id، والعلاقات من نفس العميل
  return query
    select 'I-11', 'جدول من غير tenant_id: ' || c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in ('tenants', 'platform_admins', 'reserved_slugs', 'pin_attempts')
      and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnotnull);
  return query
    select 'I-11', o.id::text from public.orders o
    join public.trucks k on k.id = o.truck_id left join public.customers c on c.id = o.customer_id
    where (p_tenant is null or o.tenant_id = p_tenant) and (k.tenant_id <> o.tenant_id or c.tenant_id <> o.tenant_id
      or exists (select 1 from public.order_items i where i.order_id = o.id and i.tenant_id <> o.tenant_id)
      or exists (select 1 from public.payments p where p.order_id = o.id and (p.tenant_id, p.truck_id) <> (o.tenant_id, o.truck_id)));
end $$;

select tests.ok((select count(*) from tests.check_invariants()) = 0, 'الثوابت سليمة');

-- الثوابت نفسها بتمسك التلاعب
begin;
update public.customers set total_paid = total_paid + 1 where plate = 'أبج123';
select tests.ok(exists (select 1 from tests.check_invariants() where rule = 'I-2'), 'تعديل سجل العميل بالإيد بيبان في الثوابت');
rollback;

\o
\echo ALL INVARIANTS PASSED
