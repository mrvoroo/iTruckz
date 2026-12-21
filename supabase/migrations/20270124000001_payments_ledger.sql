-- =====================================================================
-- iTruckz — المرحلة 1: دفتر الدفعات
-- كل حركة فلوس سطر في payments ما بيتعدّلش وما بيتمسحش. الوردية والتقارير والضريبة بتجمع منه.
-- مفيش مستخدم يكتب على orders أو customers مباشرة: الدوال بس.
-- =====================================================================

-- ---------- 1) الجداول ----------
create type app.payment_kind as enum ('sale', 'refund', 'correction');

alter table public.tenants add column day_cutoff time not null default '04:00' check (day_cutoff < '12:00');

alter table public.orders
  add column vat_rate numeric(5, 2) not null default 0,
  add column vat_amount numeric(12, 2) not null default 0,
  add column client_total numeric(12, 2);
create index orders_paid_at_idx on public.orders (tenant_id, paid_at) where paid_at is not null;
create index orders_cancelled_at_idx on public.orders (tenant_id, cancelled_at) where cancelled_at is not null;

-- NaN >= 0 صح في Postgres، وسطر واحد منه بيبوّظ الدفتر للأبد
alter table public.products add constraint products_money_is_number check (price <> 'NaN' and cost <> 'NaN');
alter table public.shifts add constraint shifts_tenant_id_uq unique (tenant_id, id);
alter table public.invoices add constraint invoices_tenant_id_uq unique (tenant_id, id);
alter table public.invoice_counters add column last_credit_note bigint not null default 0;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  order_id uuid not null,
  shift_id uuid,
  kind app.payment_kind not null,
  method app.payment_method not null check (method <> 'later'),
  amount numeric(12, 2) not null check (amount <> 0 and amount <> 'NaN'), -- السالب = فلوس خارجة
  bank_account_id uuid,
  at timestamptz not null,                            -- وقت الحركة الحقيقي
  recorded_at timestamptz not null default clock_timestamp(),
  by uuid references auth.users (id),
  reason text,
  check ((kind = 'sale' and amount > 0) or (kind = 'refund' and amount < 0) or kind = 'correction'),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id),
  foreign key (tenant_id, order_id) references public.orders (tenant_id, id) on delete cascade,
  foreign key (tenant_id, shift_id) references public.shifts (tenant_id, id),
  foreign key (tenant_id, bank_account_id) references public.bank_accounts (tenant_id, id)
);
create index payments_at_idx on public.payments (tenant_id, at);
create index payments_order_idx on public.payments (tenant_id, order_id);
create index payments_shift_idx on public.payments (tenant_id, shift_id);
create index payments_bank_idx on public.payments (tenant_id, bank_account_id) where bank_account_id is not null;

create table public.product_prices (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  product_id uuid not null,
  price numeric(10, 2) not null,
  cost numeric(10, 2) not null,
  valid_from timestamptz not null default clock_timestamp(),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id) on delete cascade
);
create index product_prices_idx on public.product_prices (tenant_id, product_id, valid_from desc);

create table public.credit_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  number bigint not null,
  invoice_id uuid not null unique,
  total numeric(12, 2) not null,
  vat numeric(12, 2) not null default 0,
  issued_at timestamptz not null default now(),
  qr_tlv text,
  unique (tenant_id, number),
  foreign key (tenant_id, invoice_id) references public.invoices (tenant_id, id)
);

alter table public.payments enable row level security;
alter table public.product_prices enable row level security;
alter table public.credit_notes enable row level security;
-- Supabase بيدّي صلاحيات تلقائية على أي جدول جديد: نشيلها كلها ونسيب القراية بس
revoke all on public.payments, public.product_prices, public.credit_notes from public, anon, authenticated, service_role;
grant select on public.payments, public.product_prices, public.credit_notes to authenticated, service_role;
create policy "truck read" on public.payments for select using (app.can_see_truck(tenant_id, truck_id));
create policy "managers read" on public.product_prices for select using (app.is_manager(tenant_id)); -- فيه التكلفة
create policy "members read" on public.credit_notes for select using (app.is_member(tenant_id));

-- الدفتر ما بيتعدّلش من أي حد. الاستثناء الوحيد: مسح العميل كله
create or replace function app.payments_immutable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.tenants t where t.id = old.tenant_id) then return old; end if;
  raise exception 'payments_immutable' using errcode = '42501';
end $$;
create trigger payments_no_change before update or delete on public.payments for each row execute function app.payments_immutable();
create trigger payments_no_truncate before truncate on public.payments for each statement execute function app.payments_immutable();

-- تاريخ الأسعار (لطلبات الجهاز اللي كان معاه منيو قديم)
create or replace function app.log_product_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.price <> old.price or new.cost <> old.cost then
    insert into public.product_prices (tenant_id, product_id, price, cost) values (new.tenant_id, new.id, new.price, new.cost);
  end if;
  return new;
end $$;
create trigger products_price_log after insert or update of price, cost on public.products for each row execute function app.log_product_price();

-- ---------- 2) نقل البيانات القديمة ----------
insert into public.product_prices (tenant_id, product_id, price, cost, valid_from)
select tenant_id, id, price, cost, now() from public.products;

update public.orders set paid_at = created_at where payment_status::text in ('paid', 'refunded') and paid_at is null;
update public.orders o set vat_amount = i.vat, vat_rate = 15
from public.invoices i where i.tenant_id = o.tenant_id and i.order_id = o.id and i.vat > 0;

insert into public.payments (tenant_id, truck_id, order_id, shift_id, kind, method, amount, bank_account_id, at, recorded_at, by, reason)
select o.tenant_id, o.truck_id, o.id,
       (select s.id from public.shifts s where s.tenant_id = o.tenant_id and s.truck_id = o.truck_id and s.opened_at <= m.at and (s.closed_at is null or s.closed_at >= m.at)
        order by s.opened_at desc limit 1),
       m.kind, case when o.payment_method = 'later' then 'cash' else o.payment_method end, m.amount,
       case when o.payment_method = 'transfer' then o.bank_account_id end, m.at, m.at, m.by, m.reason
from public.orders o
cross join lateral (
  select 'sale'::app.payment_kind kind, o.total amount, o.paid_at at, o.created_by by, null::text reason
  where o.payment_status::text in ('paid', 'refunded')
  union all
  select 'refund', -o.total, coalesce(o.cancelled_at, o.paid_at), o.cancelled_by, o.cancel_reason
  where o.payment_status::text = 'refunded'
) m
where o.total > 0;

-- فواتير اترجعت فلوسها زمان من غير إشعار دائن
insert into public.credit_notes (tenant_id, number, invoice_id, total, vat, issued_at, qr_tlv)
select i.tenant_id, row_number() over (partition by i.tenant_id order by x.at, i.number), i.id, i.total, coalesce(i.vat, 0), x.at,
       case when i.vat_number is not null then app.zatca_tlv(i.seller_name, i.vat_number, x.at, i.total, i.vat) end
from public.invoices i join public.orders o on o.tenant_id = i.tenant_id and o.id = i.order_id
cross join lateral (select coalesce(o.cancelled_at, o.paid_at) at) x
where o.payment_status::text = 'refunded';
update public.invoice_counters c set last_credit_note = x.n
from (select tenant_id, max(number) n from public.credit_notes group by 1) x where x.tenant_id = c.tenant_id;

-- ---------- 3) يوم العربة ----------
-- اليوم بيبدأ الساعة day_cutoff بتوقيت الرياض: بيع 2 الفجر بيتحسب على اليوم اللي قبله
create or replace function app.business_day(t uuid, ts timestamptz) returns date
language sql stable security definer set search_path = '' as $$
  select ((ts at time zone 'Asia/Riyadh') - coalesce((select x.day_cutoff from public.tenants x where x.id = t), '04:00')::interval)::date
$$;
create or replace function app.day_start(t uuid, d date) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select (d + coalesce((select x.day_cutoff from public.tenants x where x.id = t), '04:00')) at time zone 'Asia/Riyadh'
$$;
revoke execute on function app.business_day(uuid, timestamptz), app.day_start(uuid, date) from public;
grant execute on function app.business_day(uuid, timestamptz), app.day_start(uuid, date) to authenticated, service_role;

-- المصروف من غير تاريخ = يوم العربة (الافتراضي القديم كان نص الليل)
create or replace function app.expense_day() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.spent_on := coalesce(new.spent_on, app.business_day(new.tenant_id, now()));
  return new;
end $$;
alter table public.expenses alter column spent_on drop default;
create trigger expenses_day before insert on public.expenses for each row execute function app.expense_day();
revoke execute on function app.expense_day() from public, anon, authenticated;

-- ---------- 4) أدوات داخلية (مش مسموح لحد ينادّيها) ----------
-- وردية العربة وقت الحركة. for share: التقفيل يستنى أي دفعة لسه بتتسجل
create or replace function app.shift_at(p_tenant uuid, p_truck uuid, p_at timestamptz) returns uuid
language sql volatile security definer set search_path = '' as $$
  select s.id from public.shifts s
  where s.tenant_id = p_tenant and s.truck_id = p_truck and s.opened_at <= p_at and (s.closed_at is null or s.closed_at >= p_at)
  order by s.opened_at desc limit 1 for share
$$;

-- يتأكد من أجزاء الدفع ويرجّعها مرتبة من الأكبر. جزء واحد من غير مبلغ = الإجمالي كله
create or replace function app.clean_parts(p_tenant uuid, p_total numeric, p_parts jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare part jsonb; v_method app.payment_method; v_amount numeric; v_bank uuid; v_sum numeric := 0; v_out jsonb := '[]'; v_n int;
begin
  if p_parts is null or jsonb_typeof(p_parts) <> 'array' then raise exception 'payment_mismatch'; end if;
  v_n := jsonb_array_length(p_parts);
  if v_n not between 1 and 10 then raise exception 'payment_mismatch'; end if;
  for part in select * from jsonb_array_elements(p_parts) loop
    v_method := coalesce(nullif(part ->> 'method', ''), 'later')::app.payment_method;
    if v_method = 'later' then raise exception 'paid_needs_method'; end if;
    v_amount := coalesce(nullif(part ->> 'amount', '')::numeric, case when v_n = 1 then p_total end);
    if v_amount is null or v_amount < 0 or v_amount <> round(v_amount, 2) or (v_amount = 0 and p_total > 0) then raise exception 'payment_mismatch'; end if;
    v_bank := case when v_method = 'transfer' then nullif(part ->> 'bank_account_id', '')::uuid end;
    if v_bank is not null and not exists (select 1 from public.bank_accounts b where b.id = v_bank and b.tenant_id = p_tenant) then raise exception 'unknown_bank'; end if;
    v_sum := v_sum + v_amount;
    v_out := v_out || jsonb_build_object('id', nullif(part ->> 'id', ''), 'method', v_method, 'amount', v_amount, 'bank_account_id', v_bank);
  end loop;
  if v_sum <> p_total then raise exception 'payment_mismatch'; end if;
  return (select jsonb_agg(x order by (x ->> 'amount')::numeric desc) from jsonb_array_elements(v_out) x);
end $$;

create or replace function app.write_sale(o public.orders, p_parts jsonb, p_at timestamptz, p_shift uuid) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.payments (id, tenant_id, truck_id, order_id, shift_id, kind, method, amount, bank_account_id, at, by)
  select coalesce((x ->> 'id')::uuid, gen_random_uuid()), o.tenant_id, o.truck_id, o.id, p_shift, 'sale', (x ->> 'method')::app.payment_method,
         (x ->> 'amount')::numeric, (x ->> 'bank_account_id')::uuid, p_at, auth.uid()
  from jsonb_array_elements(p_parts) x
  where (x ->> 'amount')::numeric > 0
$$;

-- صافي المدفوع على الطلب بكل طريقة
create or replace function app.order_balance(p_order uuid) returns table (method app.payment_method, bank_account_id uuid, amount numeric)
language sql stable security definer set search_path = '' as $$
  select p.method, p.bank_account_id, sum(p.amount) from public.payments p where p.order_id = p_order group by 1, 2 having sum(p.amount) <> 0
$$;

create or replace function app.vat_of(p_tenant uuid, p_total numeric, out rate numeric, out amount numeric)
language sql stable security definer set search_path = '' as $$
  select case when t.vat_number is not null then 15 else 0 end, case when t.vat_number is not null then round(p_total * 15 / 115, 2) else 0 end
  from public.tenants t where t.id = p_tenant
$$;

create or replace function app.log_order(p_tenant uuid, p_order uuid, p_action text, p_data jsonb) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data) values (p_tenant, auth.uid(), p_action, 'order', p_order::text, p_data)
$$;

revoke execute on function app.payments_immutable(), app.log_product_price(), app.shift_at(uuid, uuid, timestamptz), app.clean_parts(uuid, numeric, jsonb),
  app.write_sale(public.orders, jsonb, timestamptz, uuid), app.order_balance(uuid), app.vat_of(uuid, numeric), app.log_order(uuid, uuid, text, jsonb)
  from public, anon, authenticated;

-- ---------- 5) قفل الجداول ----------
revoke all on public.orders, public.customers from authenticated;
grant select on public.orders to authenticated;
grant select, delete on public.customers to authenticated; -- المسح للمدير بس (RLS)، ولعميل من غير طلبات بس
drop policy "truck update" on public.orders;
drop policy "staff update" on public.customers;

-- قواعد حالة الطلب. الفلوس وسجل العميل في الدوال تحت
create or replace function app.guard_order_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role app.member_role := app.my_role(new.tenant_id);
begin
  if new.id <> old.id or new.tenant_id <> old.tenant_id or new.truck_id <> old.truck_id or new.number is distinct from old.number
     or new.total <> old.total or new.cost_total <> old.cost_total or new.created_by <> old.created_by or new.created_at <> old.created_at
     or new.business_day <> old.business_day or new.client_total is distinct from old.client_total or new.customer_id is distinct from old.customer_id
     or (old.payment_status <> 'unpaid' and (new.paid_at is distinct from old.paid_at or new.vat_amount <> old.vat_amount or new.vat_rate <> old.vat_rate)) then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  if old.status in ('delivered', 'cancelled') and (new.status <> old.status or new.payment_status <> old.payment_status) then
    raise exception 'order_closed';
  end if;

  if new.status <> old.status then
    if auth.uid() is not null then
      if v_role = 'kitchen' and not (old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready')) then
        raise exception 'kitchen_forbidden' using errcode = '42501';
      end if;
      if not ((old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready'), ('ready','delivered'))
              or new.status = 'cancelled') then
        raise exception 'invalid_transition';
      end if;
    end if;
    if new.status = 'delivered' and new.payment_status <> 'paid' then raise exception 'deliver_requires_payment'; end if;
    if new.status = 'cancelled' then new.cancelled_at := now(); new.cancelled_by := auth.uid(); end if;
    if new.status = 'preparing' then new.preparing_at := now(); end if;
    if new.status = 'ready' then new.ready_at := now(); end if;
    if new.status = 'delivered' then new.delivered_at := now(); end if;
  end if;
  return new;
end $$;

-- ---------- 6) دوال الطلب ----------
create or replace function public.advance_order(p_order uuid, p_to app.order_status) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_see_truck(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_to is null or p_to not in ('preparing', 'ready', 'delivered') then raise exception 'invalid_transition'; end if;
  if o.status = p_to then return o; end if;
  update public.orders set status = p_to where id = p_order returning * into o;
  return o;
end $$;

create or replace function public.pay_order(p_order uuid, p_parts jsonb) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_parts jsonb; v_vat record;
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.payment_status <> 'unpaid' then
    -- نفس الدفعة اتبعتت تاني (دوستين، أو الرد ضاع): نرجّع نفس النتيجة
    if o.payment_status = 'paid' and o.total = 0 then return o; end if; -- مفيش سطر نقارن بيه
    if o.payment_status = 'paid' and jsonb_typeof(p_parts) = 'array' and jsonb_array_length(p_parts) > 0 and not exists (
      select 1 from jsonb_array_elements(p_parts) x
      where not exists (select 1 from public.payments p where p.order_id = o.id and p.kind = 'sale' and p.id::text = lower(x ->> 'id') and p.method::text = x ->> 'method'
                        and (nullif(x ->> 'amount', '') is null or p.amount = (x ->> 'amount')::numeric))) then
      return o;
    end if;
    raise exception 'already_paid';
  end if;
  if o.status = 'cancelled' then raise exception 'order_closed'; end if;

  v_parts := app.clean_parts(o.tenant_id, o.total, p_parts);
  perform app.write_sale(o, v_parts, now(), app.shift_at(o.tenant_id, o.truck_id, now()));
  select * into v_vat from app.vat_of(o.tenant_id, o.total);
  update public.orders set payment_status = 'paid', paid_at = now(), payment_method = (v_parts -> 0 ->> 'method')::app.payment_method,
    bank_account_id = (v_parts -> 0 ->> 'bank_account_id')::uuid, vat_rate = v_vat.rate, vat_amount = v_vat.amount
  where id = p_order returning * into o;
  update public.customers c set total_paid = c.total_paid + o.total where c.id = o.customer_id;
  perform app.log_order(o.tenant_id, o.id, 'payment', jsonb_build_object(
    'from', jsonb_build_object('status', o.status, 'payment', 'unpaid'),
    'to', jsonb_build_object('status', o.status, 'payment', 'paid', 'method', o.payment_method), 'parts', v_parts));
  return o;
end $$;

create or replace function public.change_payment_method(p_order uuid, p_method app.payment_method, p_bank uuid, p_reason text) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_parts jsonb; v_from jsonb; v_shift uuid; v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200);
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.is_manager(o.tenant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'reason_required'; end if;
  if o.payment_status <> 'paid' then raise exception 'not_paid'; end if;
  v_parts := app.clean_parts(o.tenant_id, o.total, jsonb_build_array(jsonb_build_object('method', p_method, 'bank_account_id', p_bank))) -> 0;

  select coalesce(jsonb_agg(to_jsonb(b)), '[]') into v_from from app.order_balance(o.id) b;
  -- نفس الطريقة ونفس الحساب: مفيش حاجة تتسجل
  if jsonb_array_length(v_from) = 1 and v_from -> 0 ->> 'method' = v_parts ->> 'method'
     and v_from -> 0 ->> 'bank_account_id' is not distinct from v_parts ->> 'bank_account_id' then return o; end if;

  if o.total > 0 then
    v_shift := app.shift_at(o.tenant_id, o.truck_id, now());
    insert into public.payments (tenant_id, truck_id, order_id, shift_id, kind, method, amount, bank_account_id, at, by, reason)
    select o.tenant_id, o.truck_id, o.id, v_shift, 'correction'::app.payment_kind, b.method, -b.amount, b.bank_account_id, now(), auth.uid(), v_reason from app.order_balance(o.id) b
    union all
    select o.tenant_id, o.truck_id, o.id, v_shift, 'correction'::app.payment_kind, (v_parts ->> 'method')::app.payment_method, o.total, (v_parts ->> 'bank_account_id')::uuid, now(), auth.uid(), v_reason;
  end if;
  update public.orders set payment_method = (v_parts ->> 'method')::app.payment_method, bank_account_id = (v_parts ->> 'bank_account_id')::uuid
  where id = p_order returning * into o;
  perform app.log_order(o.tenant_id, o.id, 'payment_method', jsonb_build_object('from', v_from, 'to', v_parts, 'reason', v_reason));
  return o;
end $$;

create or replace function public.cancel_order(p_order uuid, p_reason text, p_refund boolean) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_role app.member_role; v_paid boolean; v_refund boolean; v_shift uuid; i public.invoices; v_num bigint;
  v_from jsonb; v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200);
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_see_truck(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  v_role := app.my_role(o.tenant_id);
  if v_role = 'kitchen' then raise exception 'kitchen_forbidden' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'cancel_requires_reason'; end if;
  if o.status in ('delivered', 'cancelled') then raise exception 'order_closed'; end if;
  v_paid := o.payment_status = 'paid';
  if v_paid and v_role not in ('owner', 'admin') then raise exception 'runner_cannot_cancel_paid' using errcode = '42501'; end if;
  if v_paid and p_refund is null then raise exception 'refund_choice_required'; end if;
  if not v_paid and p_refund then raise exception 'not_paid'; end if;
  v_refund := v_paid and p_refund;
  v_from := jsonb_build_object('status', o.status, 'payment', o.payment_status);

  if v_refund then
    v_shift := app.shift_at(o.tenant_id, o.truck_id, now());
    insert into public.payments (tenant_id, truck_id, order_id, shift_id, kind, method, amount, bank_account_id, at, by, reason)
    select o.tenant_id, o.truck_id, o.id, v_shift, 'refund', b.method, -b.amount, b.bank_account_id, now(), auth.uid(), v_reason from app.order_balance(o.id) b;
    -- ليه فاتورة؟ إشعار دائن في نفس العملية
    select * into i from public.invoices x where x.tenant_id = o.tenant_id and x.order_id = o.id;
    if found then
      update public.invoice_counters c set last_credit_note = c.last_credit_note + 1 where c.tenant_id = o.tenant_id returning c.last_credit_note into v_num;
      insert into public.credit_notes (tenant_id, number, invoice_id, total, vat, issued_at, qr_tlv)
      values (o.tenant_id, v_num, i.id, i.total, coalesce(i.vat, 0), now(),
              case when i.vat_number is not null then app.zatca_tlv(i.seller_name, i.vat_number, now(), i.total, i.vat) end);
    end if;
  end if;

  update public.orders set status = 'cancelled', cancel_reason = v_reason,
    payment_status = case when v_refund then 'refunded' else o.payment_status::text end::app.payment_status
  where id = p_order returning * into o;
  update public.customers c set orders_count = greatest(0, c.orders_count - 1),
    total_paid = greatest(0, c.total_paid - case when v_refund then o.total else 0 end)
  where c.id = o.customer_id;
  perform app.log_order(o.tenant_id, o.id, 'cancel', jsonb_build_object('from', v_from,
    'to', jsonb_build_object('status', o.status, 'payment', o.payment_status, 'method', o.payment_method),
    'reason', v_reason, 'refunded', v_refund, 'credit_note', v_num));
  return o;
end $$;

-- null = سيبها زي ما هي، وفاضي = امسحها
create or replace function public.update_customer(p_customer uuid, p_car_type text, p_car_color text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.customers;
begin
  select * into c from public.customers x where x.id = p_customer for update;
  if not found or coalesce(app.my_role(c.tenant_id) not in ('owner', 'admin', 'runner'), true) then raise exception 'forbidden' using errcode = '42501'; end if;
  if nullif(trim(p_phone), '') is not null and trim(p_phone) !~ '^\+?[0-9]{7,15}$' then raise exception 'invalid_phone'; end if;
  update public.customers set
    car_type = case when p_car_type is null then car_type else left(nullif(trim(p_car_type), ''), 30) end,
    car_color = case when p_car_color is null then car_color else left(nullif(trim(p_car_color), ''), 20) end,
    phone = case when p_phone is null then phone else nullif(trim(p_phone), '') end
  where id = p_customer;
end $$;

-- ---------- 7) الطلب الجديد ----------
-- جديد: parts (دفع مقسوم)، menu_at (آخر مرة الجهاز نزّل المنيو، بوقت السيرفر)، client_total (اللي الموظف شافه)، sent_at (ساعة الجهاز وقت الرفع)
create or replace function public.place_order(p_tenant uuid, p_order jsonb)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p_order ->> 'id')::uuid;
  v_truck uuid := (p_order ->> 'truck_id')::uuid;
  v_role app.member_role := app.my_role(p_tenant);
  v_existing public.orders;
  v_order public.orders;
  v_customer uuid;
  v_plate text := nullif(upper(regexp_replace(coalesce(p_order ->> 'plate', ''), '\s+', '', 'g')), '');
  v_phone text := nullif(trim(coalesce(p_order ->> 'phone', '')), '');
  v_device timestamptz := nullif(p_order ->> 'device_created_at', '')::timestamptz;
  v_sent timestamptz := nullif(p_order ->> 'sent_at', '')::timestamptz;
  v_menu timestamptz := nullif(p_order ->> 'menu_at', '')::timestamptz;
  v_client numeric(12, 2) := nullif(p_order ->> 'client_total', '')::numeric;
  v_real timestamptz;
  v_at timestamptz;
  v_parts jsonb;
  v_shift uuid;
  v_flag text;
  v_vat record;
  v_day date;
  v_num int;
  v_qty int;
  v_price numeric(10, 2);
  v_unit_cost numeric(10, 2);
  v_total numeric(12, 2) := 0;
  v_cost numeric(12, 2) := 0;
  v_items jsonb := '[]';
  v_old jsonb := '[]';
  it jsonb;
  p public.products;
begin
  if v_role is null or v_role not in ('owner', 'admin', 'runner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not app.can_see_truck(p_tenant, v_truck) then raise exception 'forbidden_truck' using errcode = '42501'; end if;

  if v_client = 'NaN' or v_client < 0 then v_client := null; end if;

  -- نفس الطلب انرفع قبل؟ نرجّعه بدون ما نكرره
  select * into v_existing from public.orders o where o.id = v_id;
  if found then
    if v_existing.tenant_id <> p_tenant or not app.can_see_truck(p_tenant, v_existing.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
    return v_existing;
  end if;

  -- وقت البيع الحقيقي = وقت الجهاز، بعد تصحيح فرق ساعته (لو بعت وقته ساعة الرفع). لقدّام أو أقدم من 24 ساعة ← وقت السيرفر
  v_real := v_device + coalesce(now() - v_sent, interval '0');
  v_at := case when v_real between now() - interval '24 hours' and now() then v_real else now() end;
  v_day := app.business_day(p_tenant, v_at);

  if jsonb_array_length(coalesce(p_order -> 'items', '[]'::jsonb)) = 0 then raise exception 'empty_order'; end if;

  -- الأسعار والتكلفة من السيرفر (مو من الجهاز): اللي كان ساري وقت ما الجهاز نزّل المنيو
  if v_menu is not null and v_menu not between now() - interval '24 hours' and now() then v_menu := null; end if;
  for it in select * from jsonb_array_elements(p_order -> 'items') loop
    select * into p from public.products pr where pr.id = (it ->> 'product_id')::uuid and pr.tenant_id = p_tenant;
    if not found then raise exception 'unknown_product'; end if;
    v_qty := coalesce(nullif(it ->> 'qty', '')::int, 1);
    if v_qty not between 1 and 99 then raise exception 'invalid_qty'; end if;
    v_price := p.price; v_unit_cost := p.cost;
    if v_menu is not null then
      select h.price, h.cost into v_price, v_unit_cost from public.product_prices h
      where h.tenant_id = p_tenant and h.product_id = p.id and h.valid_from <= v_menu order by h.valid_from desc, h.id desc limit 1;
      if not found then v_price := p.price; v_unit_cost := p.cost; end if;
      if v_price <> p.price then v_old := v_old || jsonb_build_object('product_id', p.id, 'name', p.name, 'used', v_price, 'current', p.price, 'qty', v_qty); end if;
    end if;
    v_total := v_total + v_qty * v_price;
    v_cost := v_cost + v_qty * v_unit_cost;
    v_items := v_items || jsonb_build_object('product_id', p.id, 'name', p.name, 'qty', v_qty, 'unit_price', v_price, 'unit_cost', v_unit_cost,
      'sugar', case when p.has_sugar then coalesce(nullif(it ->> 'sugar', ''), 'normal') end, 'note', nullif(it ->> 'note', ''));
  end loop;

  -- الدفع: parts، أو paid + payment_method القديم
  if jsonb_typeof(p_order -> 'parts') = 'array' and jsonb_array_length(p_order -> 'parts') > 0 then
    v_parts := app.clean_parts(p_tenant, v_total, p_order -> 'parts');
  elsif coalesce((p_order ->> 'paid')::boolean, false) then
    v_parts := app.clean_parts(p_tenant, v_total, jsonb_build_array(jsonb_build_object('method', p_order ->> 'payment_method', 'bank_account_id', p_order ->> 'bank_account_id')));
  end if;
  select * into v_vat from app.vat_of(p_tenant, v_total);

  -- الوردية قبل العميل (نفس ترتيب القفل في pay_order وcancel_order، وإلا deadlock مع التقفيل)
  if v_parts is not null then
    v_shift := app.shift_at(p_tenant, v_truck, v_at);
    if v_shift is null and v_at < now() then
      -- وقت الجهاز وقع بين ورديتين: على الوردية المفتوحة، عشان الكاش ما يختفيش بتأخير ساعة الجهاز
      v_shift := app.shift_at(p_tenant, v_truck, now());
      if v_shift is not null then v_flag := 'outside_shift'; end if;
    elsif exists (select 1 from public.shifts s where s.id = v_shift and s.closed_at is not null) then
      v_flag := 'late_cash';
    end if;
  end if;

  -- العميل باللوحة (أو الجوال لو ما فيه لوحة)
  if v_plate is not null then
    insert into public.customers (tenant_id, plate, car_type, car_color, phone)
    values (p_tenant, v_plate, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', ''), v_phone)
    on conflict (tenant_id, plate) where plate is not null do update
      set car_type = coalesce(excluded.car_type, public.customers.car_type),
          car_color = coalesce(excluded.car_color, public.customers.car_color),
          phone = coalesce(excluded.phone, public.customers.phone)
    returning id into v_customer;
  elsif v_phone is not null then
    select c.id into v_customer from public.customers c where c.tenant_id = p_tenant and c.phone = v_phone limit 1;
    if v_customer is null then
      insert into public.customers (tenant_id, phone, car_type, car_color)
      values (p_tenant, v_phone, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', '')) returning id into v_customer;
    end if;
  end if;

  insert into public.order_counters (tenant_id, truck_id, business_day, last_number) values (p_tenant, v_truck, v_day, 1)
  on conflict (tenant_id, truck_id, business_day) do update set last_number = public.order_counters.last_number + 1
  returning last_number into v_num;

  insert into public.orders (id, tenant_id, truck_id, number, business_day, customer_id, car_type, car_color, plate, phone, note,
                             payment_status, payment_method, bank_account_id, total, cost_total, client_total, vat_rate, vat_amount,
                             created_by, device_created_at, paid_at)
  values (v_id, p_tenant, v_truck, v_num, v_day, v_customer, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', ''),
          v_plate, v_phone, nullif(p_order ->> 'note', ''),
          case when v_parts is null then 'unpaid' else 'paid' end::app.payment_status,
          coalesce(v_parts -> 0 ->> 'method', 'later')::app.payment_method, (v_parts -> 0 ->> 'bank_account_id')::uuid,
          v_total, v_cost, v_client, v_vat.rate, v_vat.amount, auth.uid(), v_device, case when v_parts is not null then v_at end)
  returning * into v_order;

  insert into public.order_items (tenant_id, order_id, product_id, name, qty, unit_price, unit_cost, sugar, note)
  select p_tenant, v_id, (x ->> 'product_id')::uuid, x ->> 'name', (x ->> 'qty')::int, (x ->> 'unit_price')::numeric, (x ->> 'unit_cost')::numeric,
         (x ->> 'sugar')::app.sugar_level, x ->> 'note'
  from jsonb_array_elements(v_items) x;

  if v_parts is not null then perform app.write_sale(v_order, v_parts, v_at, v_shift); end if;

  if v_customer is not null then
    update public.customers c set orders_count = c.orders_count + 1, last_order_at = greatest(c.last_order_at, v_at),
      total_paid = c.total_paid + case when v_parts is not null then v_order.total else 0 end
    where c.id = v_customer;
  end if;

  if v_real < now() - interval '24 hours' then
    perform app.log_order(p_tenant, v_id, 'late_upload', jsonb_build_object('device_at', v_device, 'counted_at', v_at, 'total', v_total, 'paid', v_parts is not null));
  end if;
  if v_flag is not null and exists (select 1 from jsonb_array_elements(v_parts) x where x ->> 'method' = 'cash') then
    perform app.log_order(p_tenant, v_id, v_flag, jsonb_build_object('at', v_at, 'shift_id', v_shift,
      'cash', (select sum((x ->> 'amount')::numeric) from jsonb_array_elements(v_parts) x where x ->> 'method' = 'cash')));
  end if;
  if v_old <> '[]' then perform app.log_order(p_tenant, v_id, 'old_price', jsonb_build_object('menu_at', v_menu, 'items', v_old)); end if;
  if v_client <> v_total then
    perform app.log_order(p_tenant, v_id, 'price_mismatch', jsonb_build_object('client_total', v_client, 'total', v_total));
  end if;
  return v_order;
end $$;

-- ---------- 8) الوردية من الدفتر ----------
drop function app.shift_numbers(public.shifts, timestamptz);
create or replace function app.shift_numbers(s public.shifts, p_until timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with p as (select * from public.payments x where x.tenant_id = s.tenant_id and x.shift_id = s.id),
  u as (
    select o.total from public.orders o
    where o.tenant_id = s.tenant_id and o.truck_id = s.truck_id and o.payment_status = 'unpaid' and o.status <> 'cancelled'
      and o.created_at >= s.opened_at and o.created_at <= p_until),
  n as (
    select coalesce(sum(amount) filter (where method = 'cash' and kind = 'sale'), 0) cash,
           coalesce(-sum(amount) filter (where method = 'cash' and kind = 'refund'), 0) cash_refunds,
           coalesce(sum(amount) filter (where method = 'cash' and kind = 'correction'), 0) cash_corrections,
           coalesce(sum(amount) filter (where method = 'card'), 0) card,
           coalesce(sum(amount) filter (where method = 'transfer'), 0) transfer,
           count(distinct order_id) filter (where kind = 'sale') paid_count
    from p)
  select to_jsonb(n) || jsonb_build_object('opening_cash', s.opening_cash, 'expected_cash', s.opening_cash + n.cash - n.cash_refunds + n.cash_corrections,
    'unpaid_count', (select count(*) from u), 'unpaid_total', coalesce((select sum(total) from u), 0))
  from n
$$;
revoke execute on function app.shift_numbers(public.shifts, timestamptz) from public, anon, authenticated;

create or replace function public.shift_summary(p_shift uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.shifts; v_late numeric(12, 2);
begin
  select * into s from public.shifts x where x.id = p_shift;
  if not found or not app.can_see_truck(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.closed_at is null then return app.shift_numbers(s, now()); end if;
  -- مقفولة: الأرقام زي ما اتقفلت. الكاش اللي وقته جواها واترفع بعد التقفيل بيبان لوحده
  v_late := (app.shift_numbers(s, s.closed_at) ->> 'expected_cash')::numeric - s.expected_cash;
  return s.summary || jsonb_build_object('late_cash', v_late, 'corrected_difference', s.counted_cash - s.expected_cash - v_late);
end $$;

create or replace function public.close_shift(p_shift uuid, p_counted numeric, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.shifts; v_sum jsonb; v_expected numeric(12, 2); v_now timestamptz;
begin
  -- القفل بيستنى أي دفعة لسه بتتسجل على الوردية (app.shift_at)
  select * into s from public.shifts x where x.id = p_shift for update;
  if not found or not app.can_run_shift(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.closed_at is not null then raise exception 'shift_closed'; end if;
  if p_counted is null or p_counted < 0 or p_counted > 1000000 then raise exception 'invalid_amount'; end if;
  v_now := clock_timestamp();
  v_sum := app.shift_numbers(s, v_now);
  v_expected := (v_sum ->> 'expected_cash')::numeric;
  v_sum := v_sum || jsonb_build_object('counted_cash', p_counted, 'difference', p_counted - v_expected);
  update public.shifts set closed_at = v_now, closed_by = auth.uid(), expected_cash = v_expected, counted_cash = p_counted,
    note = nullif(trim(coalesce(p_note, '')), ''), summary = v_sum
  where id = p_shift;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (s.tenant_id, auth.uid(), 'close', 'shift', s.id::text, v_sum);
  return v_sum;
end $$;

-- ---------- 9) التقرير من الدفتر ----------
-- الإيراد والمرتجع بيوم الحركة نفسها. التكلفة بيوم البيع، ولو اتلغى بتتشال يوم الإلغاء (ولو كان اتجهز بتدخل في الهدر)
create or replace function public.profit_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 370 then raise exception 'invalid_range'; end if;
  v_a := app.day_start(p_tenant, p_from);
  v_b := app.day_start(p_tenant, p_to + 1);

  with o as (
    select * from public.orders x
    where x.tenant_id = p_tenant and x.business_day between p_from and p_to and (p_truck is null or x.truck_id = p_truck)
  ),
  pay as (
    select x.*, app.business_day(p_tenant, x.at) as day from public.payments x
    where x.tenant_id = p_tenant and x.at >= v_a and x.at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  sale as ( -- اتدفع في الفترة
    select * from public.orders x where x.tenant_id = p_tenant and x.paid_at >= v_a and x.paid_at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  void as ( -- اتلغى في الفترة
    select * from public.orders x where x.tenant_id = p_tenant and x.cancelled_at >= v_a and x.cancelled_at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  ex as (
    select * from public.expenses e
    where e.tenant_id = p_tenant and e.spent_on between p_from and p_to and (p_truck is null or e.truck_id = p_truck)
  ),
  n as (
    select coalesce((select sum(amount) from pay), 0) revenue,
      coalesce((select -sum(amount) from pay where kind = 'refund'), 0) refunds,
      coalesce((select sum(vat_amount) from sale), 0) - coalesce((select sum(vat_amount) from void where payment_status::text = 'refunded'), 0) vat,
      coalesce((select sum(cost_total) from sale), 0) - coalesce((select sum(cost_total) from void where paid_at is not null), 0) cost,
      coalesce((select sum(cost_total) from void where coalesce(preparing_at, ready_at) is not null), 0) waste,
      coalesce((select sum(amount) from ex), 0) expenses,
      (select count(*) from o where status <> 'cancelled') orders
  )
  select to_jsonb(n) || jsonb_build_object(
    'net', n.revenue - n.vat - n.cost - n.waste - n.expenses,
    'cancelled', (select count(*) from o where status = 'cancelled'),
    'unpaid', coalesce((select sum(total) from o where payment_status = 'unpaid' and status <> 'cancelled'), 0),
    'by_method', (select coalesce(jsonb_object_agg(method, s), '{}'::jsonb) from (select method, sum(amount) s from pay group by 1) x),
    'transfers', (
      select coalesce(jsonb_agg(jsonb_build_object('label', coalesce(b.label, 'بدون حساب'), 'total', x.s, 'count', x.c) order by x.s desc), '[]'::jsonb)
      from (select bank_account_id, sum(amount) s, count(distinct order_id) filter (where amount > 0) c from pay where method = 'transfer' group by 1) x
      left join public.bank_accounts b on b.id = x.bank_account_id where x.s <> 0),
    'top_products', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.revenue desc), '[]'::jsonb) from (
        select i.name, sum(i.qty) qty, sum(i.qty * i.unit_price) revenue, sum(i.qty * (i.unit_price - i.unit_cost)) profit
        from public.order_items i join sale s on s.id = i.order_id
        where i.tenant_id = p_tenant and s.status <> 'cancelled' group by i.name order by 3 desc limit 8) t),
    'hours', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'orders', c) order by h), '[]'::jsonb)
      from (select extract(hour from created_at at time zone 'Asia/Riyadh')::int h, count(*) c from o where status <> 'cancelled' group by 1) x),
    'staff', (
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(m.display_name, '—'), 'orders', x.c, 'sales', x.s) order by x.s desc), '[]'::jsonb)
      from (
        select uid, sum(c)::int c, sum(s) s from (
          select created_by uid, count(*) c, 0::numeric s from o where status <> 'cancelled' group by 1
          union all
          select q.created_by, 0, sum(pay.amount) from pay join public.orders q on q.id = pay.order_id group by 1) z
        group by 1) x
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = x.uid),
    'customers', (
      select coalesce(jsonb_agg(jsonb_build_object('plate', c.plate, 'car', concat_ws(' · ', c.car_type, c.car_color), 'orders', x.n, 'paid', x.s) order by x.s desc), '[]'::jsonb)
      from (select customer_id, count(*) n, sum(total) s from sale where customer_id is not null and status <> 'cancelled' group by 1 order by 3 desc limit 5) x
      join public.customers c on c.id = x.customer_id),
    'expenses_by', (select coalesce(jsonb_object_agg(category, s), '{}'::jsonb) from (select category, sum(amount) s from ex group by 1) x),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object('day', g::date, 'revenue', coalesce(x.s, 0)) order by g), '[]'::jsonb)
      from generate_series(p_from, p_to, interval '1 day') g left join (select day, sum(amount) s from pay group by 1) x on x.day = g::date)
  ) into r from n;
  return r;
end $$;

-- ---------- 10) الفاتورة: الضريبة اللي اتخزنت وقت البيع ----------
create or replace function public.issue_invoice(p_order uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare o public.orders; t public.tenants; v public.invoices; v_num bigint; v_at timestamptz; v_no text;
begin
  -- القفل عشان الفاتورة ورجوع الفلوس ما يحصلوش سوا
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v from public.invoices i where i.tenant_id = o.tenant_id and i.order_id = o.id;
  if found then return v; end if;
  if o.payment_status <> 'paid' then raise exception 'invoice_requires_payment'; end if;

  select * into t from public.tenants x where x.id = o.tenant_id;
  if o.vat_rate > 0 then
    v_no := t.vat_number;
    if v_no is null then raise exception 'vat_number_missing'; end if;
  end if;
  insert into public.invoice_counters (tenant_id, last_number) values (o.tenant_id, 1)
  on conflict (tenant_id) do update set last_number = public.invoice_counters.last_number + 1
  returning last_number into v_num;

  v_at := coalesce(o.paid_at, now());
  insert into public.invoices (tenant_id, order_id, number, issued_at, seller_name, vat_number, total, vat, qr_tlv)
  values (o.tenant_id, o.id, v_num, v_at, t.name, v_no, o.total, o.vat_amount,
          case when v_no is not null then app.zatca_tlv(t.name, v_no, v_at, o.total, o.vat_amount) end)
  returning * into v;
  return v;
end $$;

revoke execute on function public.advance_order(uuid, app.order_status), public.pay_order(uuid, jsonb), public.cancel_order(uuid, text, boolean),
  public.change_payment_method(uuid, app.payment_method, uuid, text), public.update_customer(uuid, text, text, text) from public, anon;
grant execute on function public.advance_order(uuid, app.order_status), public.pay_order(uuid, jsonb), public.cancel_order(uuid, text, boolean),
  public.change_payment_method(uuid, app.payment_method, uuid, text), public.update_customer(uuid, text, text, text) to authenticated;
