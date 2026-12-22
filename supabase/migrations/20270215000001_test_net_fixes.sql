-- =====================================================================
-- اللي اختبارات المرحلة 3 لقته: اشتراك خلص وعلى الجهاز طلبات، TRUNCATE، فواتير المطبخ، ورقم الطلب
-- قبل التطبيق على داتابيز فيها بيانات: القيد الفريد هيقف لو فيه رقمين زي بعض في نفس اليوم والعربة
-- =====================================================================

-- ---------- 1) الاشتراك وقت البيع ----------
create or replace function app.tenant_active(t uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (x.status = 'active' and (x.paid_until is null or x.paid_until + interval '2 days' > p_at))
        or (x.status = 'trial' and x.trial_ends_at > p_at)
    from public.tenants x where x.id = t
  ), false)
$$;
create or replace function app.tenant_active(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select app.tenant_active(t, now()) $$;
revoke execute on function app.tenant_active(uuid, timestamptz) from public, anon, authenticated;

-- الفحص انتقل لـ place_order (المكان الوحيد اللي بيضيف طلب) عشان هو اللي عارف وقت البيع
drop trigger orders_require_active on public.orders;
drop function app.guard_order_insert();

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
  v_offline boolean := coalesce((p_order ->> 'offline')::boolean, false);
  v_dev uuid := nullif(p_order ->> 'device_id', '')::uuid;
  v_seq numeric := nullif(p_order ->> 'device_seq', '')::numeric;
  v_cash numeric(12, 2);
  v_open boolean;
  v_last uuid;
  v_num int;
  v_priced jsonb;
  v_sub numeric(12, 2);
  v_total numeric(12, 2);
  v_cost numeric(12, 2);
  v_old jsonb;
  v_disc public.order_discounts;
  v_free boolean;
  v_expired boolean;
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
    return app.mask_order(v_existing);
  end if;

  -- وقت البيع الحقيقي = وقت الجهاز، بعد تصحيح فرق ساعته (لو بعت وقته ساعة الرفع). لقدّام أو أقدم من 24 ساعة ← وقت السيرفر
  v_real := v_device + coalesce(now() - v_sent, interval '0');
  v_at := case when v_real between now() - interval '24 hours' and now() then v_real else now() end;
  v_day := app.business_day(p_tenant, v_at);

  -- الاشتراك وقت البيع، مش وقت الرفع: اللي اتباع بدون نت قبل ما يخلص يتقبل. أقدم من 24 ساعة وقته = وقت الرفع، فما يفتحش باب بيع بعد الانتهاء
  if not app.tenant_active(p_tenant, case when v_offline then v_at else now() end) then raise exception 'subscription_inactive' using errcode = '42501'; end if;
  v_expired := not app.tenant_active(p_tenant);

  if jsonb_array_length(coalesce(p_order -> 'items', '[]'::jsonb)) = 0 then raise exception 'empty_order'; end if;

  -- الأسعار والتكلفة من السيرفر (مو من الجهاز): اللي كان ساري وقت ما الجهاز نزّل المنيو
  if v_menu is not null and v_menu not between now() - interval '24 hours' and now() then v_menu := null; end if;
  v_priced := app.price_items(p_tenant, p_order -> 'items', v_menu, v_offline, case when v_offline then v_day else app.business_day(p_tenant, now()) end);
  v_sub := (v_priced ->> 'subtotal')::numeric;
  v_cost := (v_priced ->> 'cost')::numeric;
  v_old := v_priced -> 'old';
  if jsonb_typeof(p_order -> 'discount') = 'object' then v_disc := app.check_discount(p_tenant, v_id, v_sub, p_order -> 'discount', v_offline); end if;
  v_total := v_sub - coalesce(v_disc.amount, 0);
  v_free := v_total = 0 and v_disc.order_id is not null; -- مجاني: مدفوع من غير أي سطر في الدفتر

  -- الدفع: parts، أو paid + payment_method القديم
  if v_free then
    null;
  elsif jsonb_typeof(p_order -> 'parts') = 'array' and jsonb_array_length(p_order -> 'parts') > 0 then
    v_parts := app.clean_parts(p_tenant, v_total, p_order -> 'parts');
  elsif coalesce((p_order ->> 'paid')::boolean, false) then
    v_parts := app.clean_parts(p_tenant, v_total, jsonb_build_array(jsonb_build_object('method', p_order ->> 'payment_method', 'bank_account_id', p_order ->> 'bank_account_id')));
  end if;
  select * into v_vat from app.vat_of(p_tenant, v_total);

  -- الوردية قبل العميل (نفس ترتيب القفل في pay_order وcancel_order، وإلا deadlock مع التقفيل)
  v_cash := coalesce((select sum((x ->> 'amount')::numeric) from jsonb_array_elements(v_parts) x where x ->> 'method' = 'cash'), 0);
  v_shift := app.shift_at(p_tenant, v_truck, v_at);
  v_open := v_shift is not null; -- كان فيه وردية وقت البيع؟
  if v_shift is null and v_at < now() then
    -- وقت الجهاز وقع بين ورديتين: على الوردية المفتوحة، عشان الكاش ما يختفيش بتأخير ساعة الجهاز
    v_shift := app.shift_at(p_tenant, v_truck, now());
    if v_shift is not null then v_flag := 'outside_shift'; end if;
  elsif exists (select 1 from public.shifts s where s.id = v_shift and s.closed_at is not null) then
    v_flag := 'late_cash';
  end if;
  if v_cash > 0 and v_shift is null then
    -- بدون نت: العميل دفع ومشي، فالطلب يتقبل بعلامة ويظهر للمالك. غير كده: افتح الوردية الأول
    if not v_offline then raise exception 'shift_required'; end if;
    v_flag := 'no_shift';
  end if;
  if v_cash = 0 then v_flag := null; end if;
  if v_dev is null or v_seq is null or v_seq not between 1 and 1000000000 or v_seq <> trunc(v_seq) then v_seq := null; end if;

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
                             payment_status, payment_method, bank_account_id, subtotal, discount_amount, total, cost_total, client_total, vat_rate, vat_amount,
                             created_by, device_created_at, paid_at, device_id, device_seq)
  values (v_id, p_tenant, v_truck, v_num, v_day, v_customer, nullif(p_order ->> 'car_type', ''), nullif(p_order ->> 'car_color', ''),
          v_plate, v_phone, nullif(p_order ->> 'note', ''),
          case when v_parts is null and not v_free then 'unpaid' else 'paid' end::app.payment_status,
          coalesce(v_parts -> 0 ->> 'method', 'later')::app.payment_method, (v_parts -> 0 ->> 'bank_account_id')::uuid,
          v_sub, coalesce(v_disc.amount, 0), v_total, v_cost, v_client, v_vat.rate, v_vat.amount, auth.uid(), v_device, case when v_parts is not null or v_free then v_at end, v_dev, v_seq)
  returning * into v_order;

  perform app.insert_items(p_tenant, v_id, v_priced -> 'items', null);
  if v_disc.order_id is not null then insert into public.order_discounts select v_disc.*; end if;

  if v_parts is not null then perform app.write_sale(v_order, v_parts, v_at, v_shift); end if;

  if v_customer is not null then
    update public.customers c set orders_count = c.orders_count + 1, last_order_at = greatest(c.last_order_at, v_at),
      total_paid = c.total_paid + case when v_parts is not null then v_order.total else 0 end
    where c.id = v_customer;
  end if;

  if v_real < now() - interval '24 hours' or v_expired then
    perform app.log_order(p_tenant, v_id, 'late_upload', jsonb_build_object('device_at', v_device, 'counted_at', v_at, 'total', v_total, 'paid', v_parts is not null, 'after_expiry', v_expired));
  end if;
  if v_flag is not null then
    perform app.log_order(p_tenant, v_id, v_flag, jsonb_build_object('at', v_at, 'shift_id', v_shift, 'cash', v_cash));
  elsif not v_open then
    -- بيع من غير وردية على عربة بتشتغل بورديات: تنبيه واحد لكل فترة بين ورديتين
    select s.id into v_last from public.shifts s where s.tenant_id = p_tenant and s.truck_id = v_truck and s.closed_at < v_at order by s.closed_at desc limit 1;
    if v_last is not null then
      perform app.raise_alert(p_tenant, v_truck, 'off_hours', 'warn', auth.uid(), 'off:' || v_last, jsonb_build_object('after_shift', v_last), false);
    end if;
  end if;
  -- جهاز أول مرة يبيع (أو بياناته اتمسحت) على عربة فيها أجهزة قبله
  if v_seq is not null and not exists (select 1 from public.orders x where x.tenant_id = p_tenant and x.device_id = v_dev and x.id <> v_id)
     and exists (select 1 from public.orders x where x.tenant_id = p_tenant and x.truck_id = v_truck and x.device_id <> v_dev) then
    perform app.raise_alert(p_tenant, v_truck, 'new_device', 'warn', auth.uid(), 'device:' || v_dev, jsonb_build_object('device_id', v_dev, 'order_id', v_id, 'number', v_num));
  end if;
  if v_old <> '[]' then perform app.log_order(p_tenant, v_id, 'old_price', jsonb_build_object('menu_at', v_menu, 'items', v_old)); end if;
  if v_priced -> 'flags' <> '[]' then perform app.log_order(p_tenant, v_id, 'old_menu', jsonb_build_object('menu_at', v_menu, 'items', v_priced -> 'flags')); end if;
  if v_priced -> 'sold_out' <> '[]' then perform app.log_order(p_tenant, v_id, 'sold_out_late', jsonb_build_object('items', v_priced -> 'sold_out')); end if;
  if v_disc.order_id is not null then perform app.after_discount(v_order, v_disc); end if;
  if v_client <> v_total then
    perform app.log_order(p_tenant, v_id, 'price_mismatch', jsonb_build_object('client_total', v_client, 'total', v_total));
  end if;
  return app.mask_order(v_order);
end $$;

-- ---------- 2) صلاحيات مالهاش لازمة: TRUNCATE بيعدّي من فوق RLS ----------
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- ---------- 3) المطبخ ما يشوفش الفواتير ----------
drop policy "members read" on public.invoices;
create policy "sellers read" on public.invoices for select using (app.my_role(tenant_id) in ('owner', 'admin', 'runner'));
drop policy "members read" on public.credit_notes;
create policy "sellers read" on public.credit_notes for select using (app.my_role(tenant_id) in ('owner', 'admin', 'runner'));

-- ---------- 4) رقم الطلب ما يتكررش في نفس اليوم والعربة ----------
alter table public.orders add constraint orders_daily_number unique (tenant_id, truck_id, business_day, number);
