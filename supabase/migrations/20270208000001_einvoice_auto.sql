-- =====================================================================
-- المرحلة 5 (الجولة 2): فاتورة لوحدها مع كل بيع عليه ضريبة، والتسجيل، والإيصال، وتنبيه المطوّر
-- من غير لمس place_order وpay_order وcancel_order وrefund_order
-- =====================================================================

-- ---------- 1) الفاتورة التلقائية ----------
-- نفس منطق issue_invoice من غير فحص الدور: بتتنادى من الـ trigger كمان
create or replace function app.write_invoice(p_order uuid) returns public.invoices
language plpgsql volatile security definer set search_path = '' as $$
declare o public.orders; t public.tenants; v public.invoices; v_num bigint; v_at timestamptz; v_no text;
begin
  -- القفل عشان الفاتورة ورجوع الفلوس ما يحصلوش سوا
  select * into o from public.orders x where x.id = p_order for update;
  select * into v from public.invoices i where i.tenant_id = o.tenant_id and i.order_id = o.id;
  if found then return v; end if;
  if o.payment_status is distinct from 'paid' then raise exception 'invoice_requires_payment'; end if;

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

create or replace function public.issue_invoice(p_order uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  return app.write_invoice(p_order);
end $$;

-- مؤجل لآخر العملية: قفل عدّاد الفواتير يبقى أقصر وقت، ودايماً بعد قفل العميل.
-- ما بيوقّعش البيع أبداً عشان الفاتورة: لو بياناتها غلط بتتسجل في سجل العمليات، والطلب بيبان «بدون فاتورة»
create or replace function app.auto_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders x where x.id = new.id;
  if not found or o.payment_status <> 'paid' or o.vat_rate <= 0 or o.total <= 0 then return null; end if;
  begin
    perform app.write_invoice(o.id);
  exception when others then
    insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
    values (o.tenant_id, auth.uid(), 'invoice_failed', 'einvoice', o.id::text, jsonb_build_object('number', o.number, 'error', sqlerrm, 'code', sqlstate));
  end;
  return null;
end $$;
create constraint trigger orders_auto_invoice_insert after insert on public.orders deferrable initially deferred
  for each row when (new.payment_status = 'paid' and new.vat_rate > 0) execute function app.auto_invoice();
create constraint trigger orders_auto_invoice_paid after update of payment_status on public.orders deferrable initially deferred
  for each row when (old.payment_status is distinct from new.payment_status and new.payment_status = 'paid' and new.vat_rate > 0) execute function app.auto_invoice();

-- البيع بيقفل: العميل ← عدّاد الفواتير. رجوع الفلوس كان بالعكس، ودلوقتي كل بيع ليه فاتورة، فكان هيبقى deadlock
-- بين بيع ومرتجع لنفس العميل. سطر المرتجع في الدفتر بيتكتب قبل الإشعار الدائن، فبنقفل العميل عنده
create or replace function app.lock_customer_on_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.customers c where c.id = (select o.customer_id from public.orders o where o.id = new.order_id) for update;
  return new;
end $$;
create trigger payments_refund_lock before insert on public.payments for each row when (new.kind = 'refund') execute function app.lock_customer_on_refund();

-- ---------- 2) رمز الإيصال ----------
-- ready: الرمز المختوم · pending: لسه بيتختم · none: العربة مش مربوطة (يفضل الرمز القديم)
create or replace function public.einvoice_receipt(p_invoice uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when q.qr is not null then jsonb_build_object('state', 'ready', 'qr', q.qr)
                when q.status = 'queued' then jsonb_build_object('state', 'pending') end
    from public.einvoice_queue q where q.invoice_id = p_invoice and q.status not in ('replaced', 'cancelled')
  ), '{"state": "none"}')
$$;

-- ---------- 3) التسجيل عند الهيئة ----------
-- قبل ما نكلم الهيئة: المالك بنفسه، والعربة مسجلة ومش مربوطة. بيرجّع اللي بيتكتب في طلب الشهادة
create or replace function public.einvoice_begin(p_tenant uuid, p_actor uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.tenants; l public.einvoice_links;
begin
  if not exists (select 1 from public.memberships m where m.tenant_id = p_tenant and m.user_id = p_actor and m.role = 'owner' and m.active) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into t from public.tenants x where x.id = p_tenant;
  if t.vat_number is null then raise exception 'vat_number_missing'; end if;
  select * into l from public.einvoice_links x where x.tenant_id = p_tenant for update;
  -- من التجربة للتشغيل مسموح (وحدة ومفاتيح وسلسلة جديدة)، والتشغيل ما يتغيرش من هنا
  if l.state in ('active', 'paused') and (l.environment = 'production' or l.environment = p ->> 'environment') then raise exception 'einvoice_already_linked'; end if;
  perform public.einvoice_save_link(p_tenant, p);
  select * into l from public.einvoice_links x where x.tenant_id = p_tenant;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, p_actor, 'link_start', 'einvoice', p_tenant::text, jsonb_build_object('environment', l.environment));
  return jsonb_build_object('unitId', l.unit_id, 'environment', l.environment, 'name', t.name, 'vatNumber', t.vat_number, 'businessType', t.business_type,
    'seller', jsonb_build_object('name', t.name, 'vatNumber', t.vat_number, 'idScheme', l.seller_id_scheme, 'id', l.seller_id,
      'street', l.street, 'buildingNo', l.building_no, 'district', l.district, 'city', l.city, 'postalCode', l.postal_code));
end $$;

-- المفاتيح والتفعيل في عملية واحدة. الشهادة طالعة على رقم ضريبي معيّن، فلو اتغير في النص نرفض
create or replace function public.einvoice_finish(p_tenant uuid, p_actor uuid, p_unit uuid, p_vat text, p_sealed text) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.einvoice_links;
begin
  select * into l from public.einvoice_links x where x.tenant_id = p_tenant for update;
  if l.state is distinct from 'pending' then raise exception 'einvoice_already_linked'; end if;
  if not exists (select 1 from public.memberships m where m.tenant_id = p_tenant and m.user_id = p_actor and m.role = 'owner' and m.active) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from public.tenants t where t.id = p_tenant and t.vat_number = p_vat for share;
  if not found then raise exception 'einvoice_vat_changed'; end if;
  perform public.einvoice_save_keys(p_tenant, p_unit, p_sealed);
  perform public.einvoice_set_state(p_tenant, 'active');
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, p_actor, 'linked', 'einvoice', p_tenant::text, jsonb_build_object('environment', l.environment));
end $$;

-- ---------- 4) تنبيه المطوّر ----------
-- المهلة 24 ساعة. بننبّه من 20 عشان يبقى فيه وقت نتصرف
create or replace function public.platform_einvoice() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not app.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'environment', x.environment, 'late', x.late, 'problem', x.problem, 'uninvoiced', x.uninvoiced, 'due_at', x.due_at, 'error', x.error)
                            order by x.due_at), '[]') into r
  from (
    select t.id, t.name, l.environment, coalesce(q.late, 0) late, coalesce(q.problem, 0) problem, o.uninvoiced, least(q.due_at, o.due_at) due_at, q.error
    from public.einvoice_links l
    join public.tenants t on t.id = l.tenant_id
    left join lateral (
      select count(*) filter (where y.status in ('queued', 'sealed')) late, count(*) filter (where y.status in ('rejected', 'blocked')) problem,
             min(y.due_at) due_at, (array_agg(y.last_error order by y.due_at) filter (where y.last_error is not null))[1] error
      from public.einvoice_queue y
      where y.tenant_id = l.tenant_id and (y.status in ('rejected', 'blocked') or (y.status in ('queued', 'sealed') and y.due_at < now() + interval '4 hours'))
    ) q on true
    left join lateral ( -- بيع من غير فاتورة خالص (نفس شرط einvoice_status): ما لوش صف في الطابور، فلازم يتعدّ لوحده
      select count(*) uninvoiced, min(b.paid_at) + interval '24 hours' due_at from public.orders b
      where b.tenant_id = l.tenant_id and b.payment_status = 'paid' and b.vat_rate > 0 and b.total > 0 and b.paid_at >= l.linked_at
        and not exists (select 1 from public.invoices i where i.tenant_id = b.tenant_id and i.order_id = b.id)
    ) o on true
    where q.late > 0 or q.problem > 0 or o.uninvoiced > 0
  ) x;
  return r;
end $$;

revoke execute on function app.write_invoice(uuid), app.auto_invoice(), app.lock_customer_on_refund() from public, anon, authenticated;
revoke execute on function public.issue_invoice(uuid), public.platform_einvoice() from public, anon;
grant execute on function public.issue_invoice(uuid), public.platform_einvoice() to authenticated;
revoke execute on function public.einvoice_receipt(uuid), public.einvoice_begin(uuid, uuid, jsonb), public.einvoice_finish(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.einvoice_receipt(uuid), public.einvoice_begin(uuid, uuid, jsonb), public.einvoice_finish(uuid, uuid, uuid, text, text) to service_role;
