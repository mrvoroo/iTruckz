-- =====================================================================
-- iTruckz — إلغاء الطلب يعدّل سجل العميل، والمدير يحدد لو الفلوس اترجعت
-- =====================================================================

-- حالة دفع جديدة: الطلب اتلغى والفلوس اترجعت للعميل
alter type app.payment_status add value if not exists 'refunded';

create or replace function app.guard_order_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role app.member_role := app.my_role(new.tenant_id);
begin
  if new.id <> old.id or new.tenant_id <> old.tenant_id or new.truck_id <> old.truck_id or new.number is distinct from old.number
     or new.total <> old.total or new.cost_total <> old.cost_total or new.created_by <> old.created_by or new.created_at <> old.created_at then
    raise exception 'immutable_field' using errcode = '42501';
  end if;

  if old.status in ('delivered', 'cancelled') and (new.status <> old.status or new.payment_status <> old.payment_status) then
    raise exception 'order_closed';
  end if;

  -- «اترجّع» مع الإلغاء بس، ولطلب كان مدفوع، والمدير بس (أو السيرفر)
  if new.payment_status::text = 'refunded' and old.payment_status::text <> 'refunded' then
    if new.status <> 'cancelled' or old.payment_status <> 'paid' then raise exception 'refund_requires_cancel'; end if;
    if auth.uid() is not null and v_role not in ('owner', 'admin') then raise exception 'only_manager_refund' using errcode = '42501'; end if;
  end if;

  if auth.uid() is not null then
    if new.status <> old.status then
      if v_role = 'kitchen' and not (old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready')) then
        raise exception 'kitchen_forbidden' using errcode = '42501';
      end if;
      if not ((old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready'), ('ready','delivered'))
              or new.status = 'cancelled') then
        raise exception 'invalid_transition';
      end if;
      if new.status = 'delivered' and new.payment_status <> 'paid' then raise exception 'deliver_requires_payment'; end if;
      if new.status = 'cancelled' then
        if coalesce(trim(new.cancel_reason), '') = '' then raise exception 'cancel_requires_reason'; end if;
        if v_role in ('runner', 'kitchen') and old.payment_status = 'paid' then raise exception 'runner_cannot_cancel_paid' using errcode = '42501'; end if;
      end if;
    end if;

    if new.payment_status <> old.payment_status or new.payment_method <> old.payment_method then
      if v_role = 'kitchen' then raise exception 'kitchen_forbidden' using errcode = '42501'; end if;
      if old.payment_status = 'paid' and new.payment_status::text = 'unpaid' and v_role not in ('owner', 'admin') then
        raise exception 'only_manager_unpay' using errcode = '42501';
      end if;
      if new.payment_status = 'paid' and new.payment_method = 'later' then raise exception 'paid_needs_method'; end if;
    end if;
  end if;

  -- الأوقات
  if new.status <> old.status then
    if new.status = 'cancelled' then new.cancelled_at := now(); new.cancelled_by := auth.uid(); end if;
    if new.status = 'preparing' then new.preparing_at := now(); end if;
    if new.status = 'ready' then new.ready_at := now(); end if;
    if new.status = 'delivered' then new.delivered_at := now(); end if;
  end if;

  -- سجل العميل: المدفوع
  if new.payment_status <> old.payment_status then
    if new.payment_status = 'paid' and old.payment_status = 'unpaid' then
      new.paid_at := now();
      update public.customers c set total_paid = c.total_paid + new.total where c.id = new.customer_id;
    elsif old.payment_status = 'paid' then -- رجع «مش مدفوع» أو «اترجّع»
      if new.payment_status::text = 'unpaid' then new.paid_at := null; end if;
      update public.customers c set total_paid = greatest(0, c.total_paid - new.total) where c.id = new.customer_id;
    end if;
  end if;

  -- سجل العميل: الطلب الملغي ما يتحسبش في عدد طلباته
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.customers c set orders_count = greatest(0, c.orders_count - 1) where c.id = new.customer_id;
  end if;

  if new.status = 'cancelled' or new.payment_status <> old.payment_status then
    insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
    values (new.tenant_id, auth.uid(), case when new.status = 'cancelled' then 'cancel' else 'payment' end, 'order', new.id::text,
            jsonb_build_object('from', jsonb_build_object('status', old.status, 'payment', old.payment_status),
                               'to', jsonb_build_object('status', new.status, 'payment', new.payment_status, 'method', new.payment_method),
                               'reason', new.cancel_reason,
                               'refunded', new.payment_status::text = 'refunded'));
  end if;
  return new;
end $$;

-- تصحيح سجلات العملاء اللي اتحسبت قبل الإصلاح (طلبات ملغية كانت محسوبة)
update public.customers c set
  orders_count = coalesce(x.cnt, 0),
  total_paid = coalesce(x.paid, 0),
  last_order_at = x.last_at
from (
  select c2.id,
         (select count(*) from public.orders o where o.customer_id = c2.id and o.status <> 'cancelled') cnt,
         (select sum(o.total) from public.orders o where o.customer_id = c2.id and o.payment_status = 'paid') paid,
         (select max(o.created_at) from public.orders o where o.customer_id = c2.id and o.status <> 'cancelled') last_at
  from public.customers c2
) x
where x.id = c.id;
