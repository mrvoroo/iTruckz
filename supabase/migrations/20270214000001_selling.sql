-- =====================================================================
-- iTruckz — المرحلة 4: البيع الحقيقي
-- أحجام وإضافات بسعرها، «خلص النهارده»، تعديل الطلب قبل الدفع، والخصم بحد وسبب.
-- كل سعر ومجموع وخصم من هنا، والجهاز بيبعت اختيارات بس.
-- =====================================================================

-- ---------- 1) الجداول ----------
create table public.option_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  min_pick int not null default 0 check (min_pick between 0 and 20),
  max_pick int not null default 1 check (max_pick between 1 and 20),
  ask boolean not null default true,                -- false: أول اختيار بيتحدد لوحده من غير ما نسأل (زي السكر)
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  check (min_pick <= max_pick)
);

-- الاختيار ما بيتمسحش (الطلبات القديمة عليه): بيتوقف بس
create table public.options (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  group_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 40),
  price numeric(10, 2) not null default 0 check (price between 0 and 100000),
  cost numeric(10, 2) not null default 0 check (cost between 0 and 100000),
  sugar app.sugar_level,                            -- مقابله عند جهاز قديم لسه بيبعت sugar
  sort int not null default 0,
  active boolean not null default true,
  unique (tenant_id, id),
  foreign key (tenant_id, group_id) references public.option_groups (tenant_id, id)
);
create index options_group_idx on public.options (tenant_id, group_id);

create table public.product_option_groups (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  product_id uuid not null,
  group_id uuid not null,
  sort int not null default 0,
  primary key (product_id, group_id),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id) on delete cascade,
  foreign key (tenant_id, group_id) references public.option_groups (tenant_id, id)
);
create index product_option_groups_group_idx on public.product_option_groups (tenant_id, group_id);

create table public.option_prices (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  option_id uuid not null,
  price numeric(10, 2) not null,
  cost numeric(10, 2) not null,
  valid_from timestamptz not null default clock_timestamp(),
  foreign key (tenant_id, option_id) references public.options (tenant_id, id)
);
create index option_prices_idx on public.option_prices (tenant_id, option_id, valid_from desc);

alter table public.products add column sold_out_on date;  -- «خلص» لو = يوم العربة. بترجع لوحدها اليوم اللي بعده
alter table public.order_items
  add column base_price numeric(10, 2),             -- سعر المنتج لوحده. unit_price = هو + اختياراته
  add column added_at timestamptz,                  -- اتضاف بعد ما الطلب اتبعت
  add constraint order_items_tenant_id_uq unique (tenant_id, id);
update public.order_items set base_price = unit_price;
alter table public.order_items alter column base_price set not null;

create table public.order_item_options (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  order_item_id uuid not null,
  option_id uuid not null,
  name text not null,
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  unit_cost numeric(10, 2) not null default 0,
  is_default boolean not null default false,        -- الاختيار العادي (سكر عادي): الشاشات ما تعرضوش
  n int not null default 0,
  primary key (order_item_id, option_id),
  foreign key (tenant_id, order_item_id) references public.order_items (tenant_id, id) on delete cascade,
  foreign key (tenant_id, option_id) references public.options (tenant_id, id)
);

alter table public.orders
  add column subtotal numeric(12, 2) not null default 0,
  add column discount_amount numeric(12, 2) not null default 0,
  add column edited_at timestamptz;
alter table public.orders disable trigger user;
update public.orders set subtotal = total;
alter table public.orders enable trigger user;
alter table public.orders add constraint orders_discount_sum check (discount_amount between 0 and subtotal and total = subtotal - discount_amount);

-- الخصم: سطر واحد لكل طلب وما بيتعدّلش. amount وbase وقت ما اتعمل، والمبلغ الحالي في orders.discount_amount
create table public.order_discounts (
  order_id uuid primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  kind text not null check (kind in ('percent', 'amount')),
  value numeric(10, 2) not null check (value > 0),
  base numeric(12, 2) not null,
  amount numeric(12, 2) not null check (amount >= 0 and amount <= base),
  reason text not null check (length(trim(reason)) > 0),
  given_by uuid not null references auth.users (id),
  approved_by uuid references auth.users (id),      -- المدير اللي وافق. null = جوه حد المندوب
  at timestamptz not null default now(),
  foreign key (tenant_id, order_id) references public.orders (tenant_id, id) on delete cascade
);
create index order_discounts_by_idx on public.order_discounts (tenant_id, given_by, at);

-- موافقة مدير برمزه على خصم لطلب بعينه. السيرفر بس يكتبها، وplace_order/discount_order يستعملوها
create table public.discount_approvals (
  order_id uuid primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  by uuid not null references auth.users (id),
  approved_by uuid not null references auth.users (id),
  kind text not null check (kind in ('percent', 'amount')),
  value numeric(10, 2) not null check (value > 0),
  max_amount numeric(12, 2) not null check (max_amount > 0), -- المبلغ اللي المدير شافه: الخصم ما يعدّيهوش
  at timestamptz not null default now()
);

-- صنف اتشال من طلب بعد ما اتبعت. order_items فيه الباقي بس، فالتقارير والفاتورة ما تتغيرش
create table public.order_removals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  order_id uuid not null,
  item_id uuid not null,
  product_id uuid,
  name text not null,
  options text,
  qty int not null check (qty > 0),
  unit_price numeric(10, 2) not null,
  unit_cost numeric(10, 2) not null,
  wasted boolean not null,                          -- اتشال بعد ما بدأ تجهيزه: تكلفته هدر
  reason text,
  by uuid not null references auth.users (id),
  at timestamptz not null default now(),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id),
  foreign key (tenant_id, order_id) references public.orders (tenant_id, id) on delete cascade,
  foreign key (tenant_id, product_id) references public.products (tenant_id, id)
);
create index order_removals_order_idx on public.order_removals (tenant_id, order_id);
create index order_removals_at_idx on public.order_removals (tenant_id, at);

alter table public.alert_rules
  add column discount_limit numeric(5, 2) not null default 10 check (discount_limit between 0 and 100), -- أكبر خصم للمندوب من غير مدير. 0 = ممنوع
  add column discount_pct numeric(5, 2) not null default 5 check (discount_pct between 0 and 100);      -- نبّهني لو خصومات الموظف عدّت النسبة دي من مبيعاته

-- ---------- 2) الصلاحيات ----------
do $$
declare t text;
begin
  foreach t in array array['option_groups', 'options', 'product_option_groups', 'option_prices', 'order_item_options', 'order_discounts', 'discount_approvals', 'order_removals'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.option_groups, public.product_option_groups, public.option_prices, public.order_discounts, public.discount_approvals to authenticated;
-- من غير التكلفة (زي المنتجات)
grant select (id, tenant_id, group_id, name, price, sugar, sort, active) on public.options to authenticated;
grant select (tenant_id, order_item_id, option_id, name, unit_price, is_default, n) on public.order_item_options to authenticated;
grant select (id, tenant_id, truck_id, order_id, item_id, product_id, name, options, qty, unit_price, wasted, reason, by, at) on public.order_removals to authenticated;
grant select (sold_out_on) on public.products to authenticated;
grant select (base_price, added_at) on public.order_items to authenticated;
grant select (subtotal, discount_amount, edited_at) on public.orders to authenticated;

create policy "members read" on public.option_groups for select using (app.is_member(tenant_id));
create policy "members read" on public.options for select using (app.is_member(tenant_id));
create policy "members read" on public.product_option_groups for select using (app.is_member(tenant_id));
create policy "managers read" on public.option_prices for select using (app.is_manager(tenant_id)); -- فيه التكلفة
create policy "truck read" on public.order_item_options for select
  using (exists (select 1 from public.order_items i where i.id = order_item_id and i.tenant_id = order_item_options.tenant_id));
create policy "truck read" on public.order_discounts for select
  using (exists (select 1 from public.orders o where o.id = order_id and o.tenant_id = order_discounts.tenant_id));
create policy "managers read" on public.discount_approvals for select using (app.is_manager(tenant_id));
create policy "truck read" on public.order_removals for select using (app.can_see_truck(tenant_id, truck_id));

create or replace function app.rows_immutable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.tenants t where t.id = old.tenant_id) then return old; end if;
  raise exception '%_immutable', tg_table_name using errcode = '42501';
end $$;
create trigger order_discounts_no_change before update or delete on public.order_discounts for each row execute function app.rows_immutable();
create trigger order_removals_no_change before update or delete on public.order_removals for each row execute function app.rows_immutable();
create trigger order_discounts_no_truncate before truncate on public.order_discounts for each statement execute function app.rows_immutable();
create trigger order_removals_no_truncate before truncate on public.order_removals for each statement execute function app.rows_immutable();

create or replace function app.log_option_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.price <> old.price or new.cost <> old.cost then
    insert into public.option_prices (tenant_id, option_id, price, cost) values (new.tenant_id, new.id, new.price, new.cost);
  end if;
  return new;
end $$;
create trigger options_price_log after insert or update of price, cost on public.options for each row execute function app.log_option_price();

-- ---------- 3) المنيو: مجموعات الاختيارات ----------
-- مجموعة السكر الجاهزة لكل عربة عندها منتجات بالسكر
create or replace function app.seed_sugar(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_group uuid;
begin
  if not exists (select 1 from public.products p where p.tenant_id = p_tenant and p.has_sugar)
     or exists (select 1 from public.options o where o.tenant_id = p_tenant and o.sugar is not null) then return; end if;
  insert into public.option_groups (tenant_id, name, min_pick, max_pick, ask) values (p_tenant, 'السكر', 1, 1, false) returning id into v_group;
  insert into public.options (tenant_id, group_id, name, sugar, sort) values
    (p_tenant, v_group, 'سكر عادي', 'normal', 1), (p_tenant, v_group, 'سكر زيادة', 'extra', 2),
    (p_tenant, v_group, 'ستيفيا', 'stevia', 3), (p_tenant, v_group, 'بدون سكر', 'none', 4);
  insert into public.product_option_groups (tenant_id, product_id, group_id)
  select p_tenant, p.id, v_group from public.products p where p.tenant_id = p_tenant and p.has_sugar;
end $$;
select app.seed_sugar(t.id) from public.tenants t;
-- بعد النقل، عشان سجل العمليات ما يتمليش بسطور ما حدش عملها
create trigger option_groups_audit after insert or update or delete on public.option_groups for each row execute function app.audit_row();
create trigger options_audit after insert or update or delete on public.options for each row execute function app.audit_row();

-- has_sugar بيفضل مظبوط لجهاز لسه فاتح الشاشة القديمة
create or replace function app.sync_has_sugar(p_tenant uuid, p_products uuid[]) returns void
language sql volatile security definer set search_path = '' as $$
  update public.products p set has_sugar = not p.has_sugar
  where p.tenant_id = p_tenant and p.id = any (p_products) and p.has_sugar <> exists (
    select 1 from public.product_option_groups l join public.options o on o.group_id = l.group_id
    where l.product_id = p.id and o.sugar is not null and o.active)
$$;

-- حفظ مجموعة كاملة: {id?, name, min_pick, max_pick, ask, options: [{id?, name, price, cost}], products?: [uuid]}
-- اللي مش في القايمة بيتوقف. products موجودة = المجموعة على المنتجات دي بالظبط
create or replace function public.save_option_group(p_tenant uuid, p_group jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p_group ->> 'id', '')::uuid; v_min int; v_max int; v_n int; v_ids uuid[] := '{}'; v_opt uuid; v_products uuid[]; v_touched uuid[]; x record;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  v_min := coalesce((p_group ->> 'min_pick')::int, 0); v_max := coalesce((p_group ->> 'max_pick')::int, 1);
  v_n := case when jsonb_typeof(p_group -> 'options') = 'array' then jsonb_array_length(p_group -> 'options') else 0 end;
  if v_n not between 1 and 30 or v_min > v_max or v_min > v_n then raise exception 'invalid_group'; end if;
  begin
    if v_id is null then
      insert into public.option_groups (tenant_id, name, min_pick, max_pick, ask, sort)
      values (p_tenant, trim(p_group ->> 'name'), v_min, v_max, coalesce((p_group ->> 'ask')::boolean, true),
              coalesce((select max(g.sort) from public.option_groups g where g.tenant_id = p_tenant), 0) + 1) returning id into v_id;
    else
      if not exists (select 1 from public.option_groups g where g.id = v_id and g.tenant_id = p_tenant and g.active) then raise exception 'forbidden' using errcode = '42501'; end if;
      update public.option_groups g set name = trim(p_group ->> 'name'), min_pick = v_min, max_pick = v_max, ask = coalesce((p_group ->> 'ask')::boolean, true)
      where g.id = v_id and (g.name, g.min_pick, g.max_pick, g.ask) is distinct from (trim(p_group ->> 'name'), v_min, v_max, coalesce((p_group ->> 'ask')::boolean, true));
    end if;
    for x in select e.v, e.n from jsonb_array_elements(p_group -> 'options') with ordinality e(v, n) loop
      v_opt := nullif(x.v ->> 'id', '')::uuid;
      if (x.v ->> 'price')::numeric <> round((x.v ->> 'price')::numeric, 2) or (x.v ->> 'cost')::numeric <> round((x.v ->> 'cost')::numeric, 2) then raise exception 'invalid_group'; end if;
      if v_opt is null then
        insert into public.options (tenant_id, group_id, name, price, cost, sort)
        values (p_tenant, v_id, trim(x.v ->> 'name'), coalesce((x.v ->> 'price')::numeric, 0), coalesce((x.v ->> 'cost')::numeric, 0), x.n) returning id into v_opt;
      else
        if not exists (select 1 from public.options o where o.id = v_opt and o.group_id = v_id and o.tenant_id = p_tenant) then raise exception 'unknown_option'; end if;
        -- اللي ما اتغيرش ما يتلمسش، عشان سجل العمليات ما يتمليش
        update public.options o set name = trim(x.v ->> 'name'), price = coalesce((x.v ->> 'price')::numeric, 0), cost = coalesce((x.v ->> 'cost')::numeric, 0), sort = x.n, active = true
        where o.id = v_opt and (o.name, o.price, o.cost, o.sort, o.active) is distinct from (trim(x.v ->> 'name'), coalesce((x.v ->> 'price')::numeric, 0), coalesce((x.v ->> 'cost')::numeric, 0), x.n::int, true);
      end if;
      v_ids := v_ids || v_opt;
    end loop;
  exception when check_violation or not_null_violation or numeric_value_out_of_range or invalid_text_representation then
    raise exception 'invalid_group';
  end;
  update public.options o set active = false where o.group_id = v_id and o.active and o.id <> all (v_ids);

  if jsonb_typeof(p_group -> 'products') = 'array' then
    select coalesce(array_agg(distinct v::uuid), '{}') into v_products from jsonb_array_elements_text(p_group -> 'products') v;
    if exists (select 1 from unnest(v_products) v where not exists (select 1 from public.products p where p.id = v and p.tenant_id = p_tenant)) then raise exception 'unknown_product'; end if;
    select coalesce(array_agg(l.product_id), '{}') into v_touched from public.product_option_groups l where l.group_id = v_id;
    delete from public.product_option_groups l where l.group_id = v_id and l.product_id <> all (v_products);
    insert into public.product_option_groups (tenant_id, product_id, group_id, sort)
    select p_tenant, v, v_id, coalesce((select max(l.sort) + 1 from public.product_option_groups l where l.product_id = v), 0) from unnest(v_products) v
    on conflict do nothing;
    if not (v_touched <@ v_products and v_products <@ v_touched) then
      insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
      values (p_tenant, auth.uid(), 'link', 'option_groups', v_id::text, jsonb_build_object('name', trim(p_group ->> 'name'), 'old', to_jsonb(v_touched), 'new', to_jsonb(v_products)));
    end if;
    perform app.sync_has_sugar(p_tenant, v_touched || v_products);
  end if;
  return v_id;
end $$;

create or replace function public.delete_option_group(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_touched uuid[];
begin
  select g.tenant_id into v_tenant from public.option_groups g where g.id = p_group;
  if v_tenant is null or not app.is_manager(v_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(array_agg(l.product_id), '{}') into v_touched from public.product_option_groups l where l.group_id = p_group;
  delete from public.product_option_groups l where l.group_id = p_group;
  update public.option_groups g set active = false where g.id = p_group and g.active;
  perform app.sync_has_sugar(v_tenant, v_touched);
end $$;

-- مجموعات منتج واحد، بالترتيب ده
create or replace function public.set_product_groups(p_product uuid, p_groups uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.products; v_old uuid[];
begin
  select * into p from public.products x where x.id = p_product;
  if not found or not app.is_manager(p.tenant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  p_groups := coalesce(p_groups, '{}');
  if exists (select 1 from unnest(p_groups) v where not exists (select 1 from public.option_groups g where g.id = v and g.tenant_id = p.tenant_id and g.active)) then
    raise exception 'unknown_group';
  end if;
  select coalesce(array_agg(l.group_id order by l.sort, l.group_id), '{}') into v_old from public.product_option_groups l where l.product_id = p_product;
  if v_old = p_groups then return; end if;
  delete from public.product_option_groups l where l.product_id = p_product;
  insert into public.product_option_groups (tenant_id, product_id, group_id, sort)
  select p.tenant_id, p_product, v, min(n) from unnest(p_groups) with ordinality u(v, n) group by v;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p.tenant_id, auth.uid(), 'options', 'products', p_product::text, jsonb_build_object('name', p.name, 'old', to_jsonb(v_old), 'new', to_jsonb(p_groups)));
  perform app.sync_has_sugar(p.tenant_id, array[p_product]);
end $$;

create or replace function public.options_with_cost(p_tenant uuid)
returns table (id uuid, group_id uuid, name text, price numeric, cost numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select o.id, o.group_id, o.name, o.price, o.cost from public.options o where o.tenant_id = p_tenant and o.active order by o.sort, o.name;
end $$;

-- «خلص النهارده»: أي حد شغال في العربة، والمطبخ أولهم
create or replace function public.set_sold_out(p_product uuid, p_out boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_day date;
begin
  select p.tenant_id into v_tenant from public.products p where p.id = p_product;
  if v_tenant is null or not app.is_member(v_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  v_day := case when p_out then app.business_day(v_tenant, now()) end;
  update public.products p set sold_out_on = v_day where p.id = p_product and p.sold_out_on is distinct from v_day;
end $$;

-- ---------- 4) تسعير الأصناف (للطلب الجديد وللتعديل) ----------
-- p_offline: البيع حصل خلاص، فالقاعدة المكسورة بتتعلّم بدل ما الطلب يترفض. غير كده بيترفض والموظف يصلّحه
create or replace function app.price_items(p_tenant uuid, p_items jsonb, p_menu timestamptz, p_offline boolean, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  it jsonb; p public.products; g record; x record;
  v_qty int; v_base numeric(10, 2); v_price numeric(10, 2); v_cost numeric(10, 2); v_op numeric(10, 2); v_oc numeric(10, 2);
  v_ids uuid[]; v_groups uuid[]; v_pick uuid; v_n int; v_sugar app.sugar_level; v_broken text; v_opts jsonb;
  v_sub numeric(12, 2) := 0; v_total_cost numeric(12, 2) := 0;
  v_items jsonb := '[]'; v_old jsonb := '[]'; v_flags jsonb := '[]'; v_sold jsonb := '[]';
begin
  for it in select * from jsonb_array_elements(p_items) loop
    select * into p from public.products pr where pr.id = (it ->> 'product_id')::uuid and pr.tenant_id = p_tenant;
    if not found then raise exception 'unknown_product'; end if;
    v_qty := coalesce(nullif(it ->> 'qty', '')::int, 1);
    if v_qty not between 1 and 99 then raise exception 'invalid_qty'; end if;
    if p.sold_out_on = p_day then
      if not p_offline then raise exception 'sold_out'; end if;
      v_sold := v_sold || jsonb_build_object('product_id', p.id, 'name', p.name, 'qty', v_qty);
    end if;

    -- سعر المنتج: اللي كان ساري وقت ما الجهاز نزّل المنيو
    v_price := p.price; v_cost := p.cost;
    if p_menu is not null then
      select h.price, h.cost into v_price, v_cost from public.product_prices h
      where h.tenant_id = p_tenant and h.product_id = p.id and h.valid_from <= p_menu order by h.valid_from desc, h.id desc limit 1;
      if not found then v_price := p.price; v_cost := p.cost; end if;
      if v_price <> p.price then v_old := v_old || jsonb_build_object('product_id', p.id, 'name', p.name, 'used', v_price, 'current', p.price, 'qty', v_qty); end if;
    end if;
    v_base := v_price;

    -- الاختيارات
    select coalesce(array_agg(v::uuid), '{}') into v_ids
    from jsonb_array_elements_text(case when jsonb_typeof(it -> 'options') = 'array' then it -> 'options' else '[]'::jsonb end) v;
    if cardinality(v_ids) > 50 then raise exception 'option_limit'; end if;
    if cardinality(v_ids) <> (select count(distinct v) from unnest(v_ids) v) then raise exception 'option_twice'; end if;
    if exists (select 1 from unnest(v_ids) v where not exists (select 1 from public.options o where o.id = v and o.tenant_id = p_tenant)) then raise exception 'unknown_option'; end if;
    v_sugar := nullif(it ->> 'sugar', '')::app.sugar_level;
    v_groups := '{}'; v_broken := null;
    for g in
      select r.id, r.name, r.min_pick, r.max_pick, r.ask, exists (select 1 from public.options o where o.group_id = r.id and o.sugar is not null) is_sugar
      from public.product_option_groups l join public.option_groups r on r.id = l.group_id
      where l.product_id = p.id and l.tenant_id = p_tenant and r.active order by l.sort, r.sort, r.id
    loop
      v_groups := v_groups || g.id;
      select count(*) into v_n from public.options o where o.id = any (v_ids) and o.group_id = g.id;
      if v_n = 0 and g.is_sugar and v_sugar is not null then -- جهاز قديم
        select o.id into v_pick from public.options o where o.group_id = g.id and o.active and o.sugar = v_sugar order by o.sort limit 1;
        if found then v_ids := v_ids || v_pick; v_n := 1; end if;
      end if;
      if v_n = 0 and g.min_pick > 0 and not g.ask then -- العادي بيتحدد لوحده، لو مجاني بس
        select o.id into v_pick from (select * from public.options q where q.group_id = g.id and q.active order by q.sort, q.id limit 1) o where o.price = 0;
        if found then v_ids := v_ids || v_pick; v_n := 1; end if;
      end if;
      if v_n < g.min_pick then v_broken := 'option_required'; elsif v_n > g.max_pick then v_broken := 'option_limit'; end if;
      if v_broken is not null and not p_offline then raise exception '%', v_broken; end if;
    end loop;
    if exists (select 1 from public.options o where o.id = any (v_ids) and (not o.active or o.group_id <> all (v_groups))) then
      v_broken := 'option_unavailable';
      if not p_offline then raise exception 'option_unavailable'; end if;
    end if;
    if v_broken is not null then v_flags := v_flags || jsonb_build_object('product_id', p.id, 'name', p.name, 'rule', v_broken); end if;

    v_opts := '[]';
    for x in
      select o.id, o.name, o.price, o.cost,
        not r.ask and o.id = (select q.id from public.options q where q.group_id = r.id and q.active order by q.sort, q.id limit 1) is_default
      from public.options o join public.option_groups r on r.id = o.group_id left join public.product_option_groups l on l.group_id = r.id and l.product_id = p.id
      where o.id = any (v_ids) order by l.sort, r.sort, r.id, o.sort, o.id
    loop
      v_op := x.price; v_oc := x.cost;
      if p_menu is not null then
        select h.price, h.cost into v_op, v_oc from public.option_prices h
        where h.tenant_id = p_tenant and h.option_id = x.id and h.valid_from <= p_menu order by h.valid_from desc, h.id desc limit 1;
        if not found then v_op := x.price; v_oc := x.cost; end if;
        if v_op <> x.price then v_old := v_old || jsonb_build_object('product_id', p.id, 'option_id', x.id, 'name', p.name || ' · ' || x.name, 'used', v_op, 'current', x.price, 'qty', v_qty); end if;
      end if;
      v_price := v_price + v_op; v_cost := v_cost + v_oc;
      v_opts := v_opts || jsonb_build_object('option_id', x.id, 'name', x.name, 'unit_price', v_op, 'unit_cost', v_oc, 'is_default', x.is_default);
    end loop;

    v_sub := v_sub + v_qty * v_price;
    v_total_cost := v_total_cost + v_qty * v_cost;
    v_items := v_items || jsonb_build_object('id', gen_random_uuid(), 'product_id', p.id, 'name', p.name, 'qty', v_qty, 'base_price', v_base, 'unit_price', v_price, 'unit_cost', v_cost,
      -- العمود القديم بيتملي من الاختيار كمان، عشان شاشة قديمة مفتوحة ما تخبّيش «بدون سكر» عن المطبخ
      'sugar', case when p.has_sugar then coalesce((select o.sugar from public.options o where o.id = any (v_ids) and o.sugar is not null limit 1), v_sugar, 'normal') end,
      'note', nullif(it ->> 'note', ''), 'options', v_opts);
  end loop;
  return jsonb_build_object('items', v_items, 'subtotal', v_sub, 'cost', v_total_cost, 'old', v_old, 'flags', v_flags, 'sold_out', v_sold);
end $$;

create or replace function app.insert_items(p_tenant uuid, p_order uuid, p_items jsonb, p_added timestamptz) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.order_items (id, tenant_id, order_id, product_id, name, qty, base_price, unit_price, unit_cost, sugar, note, added_at)
  select (x ->> 'id')::uuid, p_tenant, p_order, (x ->> 'product_id')::uuid, x ->> 'name', (x ->> 'qty')::int, (x ->> 'base_price')::numeric, (x ->> 'unit_price')::numeric,
         (x ->> 'unit_cost')::numeric, (x ->> 'sugar')::app.sugar_level, x ->> 'note', p_added
  from jsonb_array_elements(p_items) x;
  insert into public.order_item_options (tenant_id, order_item_id, option_id, name, unit_price, unit_cost, is_default, n)
  select p_tenant, (x ->> 'id')::uuid, (o.v ->> 'option_id')::uuid, o.v ->> 'name', (o.v ->> 'unit_price')::numeric, (o.v ->> 'unit_cost')::numeric, (o.v ->> 'is_default')::boolean, o.n
  from jsonb_array_elements(p_items) x cross join lateral jsonb_array_elements(x -> 'options') with ordinality o(v, n);
$$;

-- اختيارات السطر كنص: «كبير، جبن زيادة» (من غير العادي)
create or replace function app.item_options(p_item uuid) returns text
language sql stable security definer set search_path = '' as $$
  select string_agg(x.name, '، ' order by x.n) from public.order_item_options x where x.order_item_id = p_item and not x.is_default
$$;

-- ---------- 5) الخصم ----------
create or replace function public.discount_limit(p_tenant uuid) returns numeric
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_member(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  return (app.alert_rules_of(p_tenant)).discount_limit;
end $$;

-- للسيرفر بس، بعد ما يتأكد من رمز المدير. الموافقة لطلب واحد وموظف واحد ومبلغ أقصى
create or replace function public.approve_discount(p_tenant uuid, p_order uuid, p_kind text, p_value numeric, p_max numeric, p_by uuid, p_approver uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_approver uuid;
begin
  if not exists (select 1 from public.memberships m where m.tenant_id = p_tenant and m.user_id = p_by and m.active and m.role in ('owner', 'admin', 'runner')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select m.user_id into v_approver from public.memberships m where m.id = p_approver and m.tenant_id = p_tenant and m.active and m.role in ('owner', 'admin');
  if v_approver is null then raise exception 'invalid_receiver'; end if;
  if p_order is null or p_kind is null or p_kind not in ('percent', 'amount') or p_value is null or p_value <= 0 or p_value <> round(p_value, 2) or p_max is null or p_max <= 0 or p_max > 9999999 or (p_kind = 'percent' and p_value > 100) then
    raise exception 'invalid_discount';
  end if;
  insert into public.discount_approvals as a (order_id, tenant_id, by, approved_by, kind, value, max_amount) values (p_order, p_tenant, p_by, v_approver, p_kind, p_value, round(p_max, 2))
  on conflict (order_id) do update set by = excluded.by, approved_by = excluded.approved_by, kind = excluded.kind, value = excluded.value, max_amount = excluded.max_amount, at = now()
  where a.tenant_id = excluded.tenant_id;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
end $$;

-- يحسب الخصم ويتأكد إن اللي بيعمله مسموح له
create or replace function app.check_discount(p_tenant uuid, p_order uuid, p_subtotal numeric, p_discount jsonb, p_offline boolean) returns public.order_discounts
language plpgsql stable security definer set search_path = '' as $$
declare d public.order_discounts; v_limit numeric;
begin
  begin
    d.kind := p_discount ->> 'kind'; d.value := (p_discount ->> 'value')::numeric;
    if d.kind not in ('percent', 'amount') or d.kind is null or d.value is null or d.value <= 0 or d.value <> (p_discount ->> 'value')::numeric or (d.kind = 'percent' and d.value > 100) then
      raise exception 'invalid_discount';
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'invalid_discount';
  end;
  d.reason := left(nullif(trim(coalesce(p_discount ->> 'reason', '')), ''), 200);
  if d.reason is null then raise exception 'discount_reason'; end if;
  d.amount := case when d.kind = 'percent' then round(p_subtotal * d.value / 100, 2) else d.value end;
  if d.amount > p_subtotal or d.amount <= 0 then raise exception 'invalid_discount'; end if;
  d.order_id := p_order; d.tenant_id := p_tenant; d.base := p_subtotal; d.given_by := auth.uid(); d.at := now();
  if app.is_manager(p_tenant) then d.approved_by := auth.uid(); return d; end if;
  v_limit := (app.alert_rules_of(p_tenant)).discount_limit;
  if p_offline then -- البيع حصل، ويمكن المالك نزّل الحد بعده: أكبر حد كان ساري في آخر 24 ساعة
    v_limit := greatest(v_limit, (select max((a.data -> 'old' ->> 'discount_limit')::numeric) from public.audit_log a
      where a.tenant_id = p_tenant and a.entity = 'rules' and a.at > now() - interval '24 hours'));
  end if;
  if d.amount <= round(p_subtotal * v_limit / 100, 2) and d.amount < p_subtotal then return d; end if;
  select a.approved_by into d.approved_by from public.discount_approvals a
  where a.order_id = p_order and a.tenant_id = p_tenant and a.by = auth.uid() and a.kind = d.kind and a.value = d.value and d.amount <= a.max_amount and a.at > now() - interval '24 hours'
    and exists (select 1 from public.memberships m where m.tenant_id = p_tenant and m.user_id = a.approved_by and m.active and m.role in ('owner', 'admin'));
  if not found then raise exception 'discount_needs_manager'; end if;
  return d;
end $$;

-- بعد تعديل الطلب: النسبة من جديد، والمبلغ ما يعدّيش نسبته الأصلية (وإلا خصم 10 على 100 يبقى طلب ببلاش بعد ما يتشال منه).
-- والمندوب ما يكبّرش خصم وافق عليه مدير بإنه يضيف أصناف
create or replace function app.rediscount(p_order uuid, p_tenant uuid, p_subtotal numeric) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare d public.order_discounts; v numeric(12, 2);
begin
  select * into d from public.order_discounts x where x.order_id = p_order;
  if not found then return 0; end if;
  v := case when d.kind = 'percent' then round(p_subtotal * d.value / 100, 2) else least(d.value, round(p_subtotal * d.amount / d.base, 2)) end;
  if not app.is_manager(p_tenant) then
    v := least(v, greatest(d.amount, round(p_subtotal * (app.alert_rules_of(p_tenant)).discount_limit / 100, 2)));
  end if;
  -- 100% بس هي اللي تخلّي الطلب مجاني
  return case when d.amount = d.base then least(v, p_subtotal) else greatest(least(v, p_subtotal - 0.01), 0) end;
end $$;

-- خصومات الموظف من مبيعاته النهارده. الطلب اللي ما اتدفعش ما يتحسبش بيع، وإلا طلب وهمي كبير يخبّي الخصم
create or replace function app.watch_discounts(p_tenant uuid, p_truck uuid, p_by uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_day date := app.business_day(p_tenant, now()); v_start timestamptz := app.day_start(p_tenant, app.business_day(p_tenant, now())); v_given numeric; v_sales numeric; r public.alert_rules := app.alert_rules_of(p_tenant);
begin
  if exists (select 1 from public.memberships m where m.tenant_id = p_tenant and m.user_id = p_by and m.role = 'owner') then return; end if;
  select coalesce(sum(x.discount_amount), 0) into v_given from public.order_discounts y join public.orders x on x.id = y.order_id
  where y.tenant_id = p_tenant and y.given_by = p_by and y.at >= v_start and x.status <> 'cancelled';
  select coalesce(sum(x.subtotal), 0) into v_sales from public.orders x
  where x.tenant_id = p_tenant and x.created_by = p_by and x.created_at >= v_start and x.status <> 'cancelled' and (x.payment_status = 'paid' or x.discount_amount > 0);
  -- المبلغ الصغير ما يستاهلش تنبيه: نفس حد العجز اللي المالك حدّده
  if v_given * 100 > r.discount_pct * v_sales and v_given >= r.shortage_limit then
    perform app.raise_alert(p_tenant, p_truck, 'many_discounts', 'bad', p_by, 'discounts:' || p_by || ':' || v_day, jsonb_build_object('amount', v_given, 'sales', v_sales));
  end if;
end $$;

-- السجل والتنبيهات بعد أي خصم
create or replace function app.after_discount(o public.orders, d public.order_discounts) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.log_order(o.tenant_id, o.id, 'discount', jsonb_build_object('kind', d.kind, 'value', d.value, 'amount', d.amount, 'subtotal', o.subtotal, 'total', o.total,
    'reason', d.reason, 'approved_by', d.approved_by, 'free', o.total = 0));
  if o.total = 0 then
    perform app.raise_alert(o.tenant_id, o.truck_id, 'free_order', 'bad', d.given_by, 'free:' || o.id,
      jsonb_build_object('order_id', o.id, 'number', o.number, 'amount', d.amount, 'reason', d.reason, 'approved_by', d.approved_by));
  end if;
  perform app.watch_discounts(o.tenant_id, o.truck_id, d.given_by);
end $$;

-- خصم على طلب اتبعت ولسه ما اتدفعش
create or replace function public.discount_order(p_order uuid, p_discount jsonb) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; d public.order_discounts; v_vat record;
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into d from public.order_discounts x where x.order_id = p_order;
  if found then
    if d.kind = p_discount ->> 'kind' and d.value::text = (p_discount ->> 'value')::numeric(10, 2)::text and d.given_by = auth.uid() then return app.mask_order(o); end if; -- دوستين
    raise exception 'discount_exists';
  end if;
  if o.payment_status <> 'unpaid' then raise exception 'discount_after_payment'; end if;
  if o.status = 'cancelled' then raise exception 'order_closed'; end if;
  d := app.check_discount(o.tenant_id, o.id, o.subtotal, p_discount, false);
  insert into public.order_discounts select d.*;
  select * into v_vat from app.vat_of(o.tenant_id, o.subtotal - d.amount);
  update public.orders x set discount_amount = d.amount, total = x.subtotal - d.amount, vat_rate = v_vat.rate, vat_amount = v_vat.amount,
    payment_status = case when x.subtotal = d.amount then 'paid' else x.payment_status::text end::app.payment_status, paid_at = case when x.subtotal = d.amount then now() end
  where x.id = p_order returning * into o;
  perform app.after_discount(o, d);
  return app.mask_order(o);
end $$;

-- ---------- 6) تعديل الطلب قبل الدفع ----------
-- إلغاء كتير (أو شيل أصناف): نسبة من طلبات نفس الموظف النهارده
create or replace function app.watch_cancels(o public.orders) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_day date := app.business_day(o.tenant_id, now()); v_start timestamptz := app.day_start(o.tenant_id, app.business_day(o.tenant_id, now())); v_cancels int; v_mine int; r public.alert_rules := app.alert_rules_of(o.tenant_id);
begin
  select count(*) into v_cancels from (
    select x.id from public.orders x where x.tenant_id = o.tenant_id and x.cancelled_by = auth.uid() and x.cancelled_at >= v_start
    union select y.order_id from public.order_removals y where y.tenant_id = o.tenant_id and y.by = auth.uid() and y.at >= v_start) z;
  select count(*) into v_mine from public.orders x where x.tenant_id = o.tenant_id and x.created_by = auth.uid() and x.business_day = v_day;
  if v_cancels >= r.cancel_min and v_cancels * 100 > r.cancel_pct * greatest(v_mine, v_cancels) then
    perform app.raise_alert(o.tenant_id, o.truck_id, 'many_cancels', 'bad', auth.uid(), 'cancels:' || auth.uid() || ':' || v_day,
      jsonb_build_object('cancels', v_cancels, 'orders', v_mine));
  end if;
end $$;

-- p_items تغييرات بس: {item_id, qty} يقلّل سطر موجود أو يشيله (qty = 0)، و{id, product_id, qty, options, note} سطر جديد.
-- اللي مش مذكور ما يتلمسش، فجهازين بيعدّلوا سوا ما يمسحوش شغل بعض. id السطر الجديد من الجهاز: دوستين = مرة واحدة
create or replace function public.edit_order(p_order uuid, p_items jsonb, p_reason text default null) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; i public.order_items; it jsonb; v_priced jsonb; v_vat record;
  v_new jsonb := '[]'; v_added jsonb := '[]'; v_removed jsonb := '[]'; v_qty int; v_id uuid; v_prep boolean; v_sub numeric(12, 2); v_cost numeric(12, 2); v_off numeric(12, 2); v_was numeric;
  v_now timestamptz := clock_timestamp(); v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 200);
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.payment_status <> 'unpaid' then raise exception 'already_paid'; end if;
  if o.status in ('delivered', 'cancelled') then raise exception 'order_closed'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'invalid_item'; end if;
  v_prep := coalesce(o.preparing_at, o.ready_at) is not null or o.status in ('preparing', 'ready');
  v_was := o.total;

  for it in select * from jsonb_array_elements(p_items) loop
    if it ? 'item_id' then
      select * into i from public.order_items x where x.id = (it ->> 'item_id')::uuid and x.order_id = p_order;
      if not found then
        if exists (select 1 from public.order_removals y where y.item_id = (it ->> 'item_id')::uuid and y.order_id = p_order) then continue; end if;
        raise exception 'invalid_item';
      end if;
      v_qty := (it ->> 'qty')::int;
      if v_qty is null or v_qty < 0 or v_qty > 99 then raise exception 'invalid_qty'; end if;
      continue when v_qty >= i.qty; -- جهاز تاني قلّله قبلنا
      if v_prep and v_reason is null then raise exception 'reason_required'; end if;
      insert into public.order_removals (tenant_id, truck_id, order_id, item_id, product_id, name, options, qty, unit_price, unit_cost, wasted, reason, by)
      values (o.tenant_id, o.truck_id, p_order, i.id, i.product_id, i.name, app.item_options(i.id), i.qty - v_qty, i.unit_price, i.unit_cost, v_prep, v_reason, auth.uid());
      v_removed := v_removed || jsonb_build_object('name', i.name, 'options', app.item_options(i.id), 'qty', i.qty - v_qty, 'unit_price', i.unit_price);
      if v_qty = 0 then delete from public.order_items x where x.id = i.id; else update public.order_items x set qty = v_qty where x.id = i.id; end if;
    else
      v_id := (it ->> 'id')::uuid;
      if v_id is null then raise exception 'invalid_item'; end if;
      continue when exists (select 1 from public.order_items x where x.id = v_id and x.order_id = p_order) or exists (select 1 from public.order_removals y where y.item_id = v_id and y.order_id = p_order);
      if exists (select 1 from public.order_items x where x.id = v_id) or exists (select 1 from jsonb_array_elements(v_new) x where x ->> 'id' = it ->> 'id') then raise exception 'invalid_item'; end if;
      v_new := v_new || jsonb_build_array(it);
    end if;
  end loop;
  if v_new = '[]' and v_removed = '[]' then return app.mask_order(o); end if;

  if v_new <> '[]' then
    if not app.tenant_active(o.tenant_id) then raise exception 'subscription_inactive'; end if;
    v_priced := app.price_items(o.tenant_id, v_new, null, false, app.business_day(o.tenant_id, now()));
    -- نفس الترتيب، فنحط رقم السطر اللي جه من الجهاز
    select jsonb_agg(p.v || jsonb_build_object('id', lower(n.v ->> 'id')) order by p.k) into v_added
    from jsonb_array_elements(v_priced -> 'items') with ordinality p(v, k) join jsonb_array_elements(v_new) with ordinality n(v, k) using (k);
    perform app.insert_items(o.tenant_id, p_order, v_added, v_now);
  end if;
  select sum(x.qty * x.unit_price), sum(x.qty * x.unit_cost) into v_sub, v_cost from public.order_items x where x.order_id = p_order;
  if v_sub is null then raise exception 'empty_order'; end if;
  v_off := app.rediscount(p_order, o.tenant_id, v_sub);
  select * into v_vat from app.vat_of(o.tenant_id, v_sub - v_off);
  -- صنف جديد على طلب جاهز: يرجع للمطبخ
  update public.orders x set subtotal = v_sub, discount_amount = v_off, total = v_sub - v_off, cost_total = v_cost, vat_rate = v_vat.rate, vat_amount = v_vat.amount, edited_at = v_now,
    status = case when x.status = 'ready' and v_new <> '[]' then 'preparing' else x.status::text end::app.order_status
  where x.id = p_order returning * into o;
  perform app.log_order(o.tenant_id, o.id, 'edit', jsonb_build_object('from', v_was, 'to', o.total, 'reason', v_reason, 'after_prep', v_prep,
    'added', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'options', app.item_options(x.id), 'qty', x.qty, 'unit_price', x.unit_price)), '[]') from public.order_items x where x.order_id = p_order and x.added_at = v_now),
    'removed', v_removed, 'discount', v_off));
  if v_removed <> '[]' then perform app.watch_cancels(o); end if;
  if v_off > 0 then perform app.watch_discounts(o.tenant_id, o.truck_id, (select d.given_by from public.order_discounts d where d.order_id = p_order)); end if;
  return app.mask_order(o);
end $$;

-- ---------- 7) دوال قديمة اتغيرت ----------
-- جديد: مجموعة السكر
create or replace function public.create_tenant(p_name text, p_slug text, p_business_type app.business_type, p_display_name text, p_city text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if exists (select 1 from public.memberships m where m.user_id = auth.uid()) then
    raise exception 'already_member' using errcode = '23505';
  end if;
  p_slug := lower(trim(p_slug));
  if not public.slug_available(p_slug) then raise exception 'slug_unavailable' using errcode = '23505'; end if;
  insert into public.tenants (name, slug, business_type, city)
  values (trim(p_name), p_slug, p_business_type, nullif(trim(coalesce(p_city, '')), '')) returning id into v_tenant;
  insert into public.trucks (tenant_id, name) values (v_tenant, 'العربة 1');
  insert into public.memberships (tenant_id, user_id, display_name, role) values (v_tenant, auth.uid(), trim(p_display_name), 'owner');
  perform app.seed_menu(v_tenant, p_business_type);
  perform app.seed_sugar(v_tenant);
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id) values (v_tenant, auth.uid(), 'create', 'tenant', v_tenant::text);
  return v_tenant;
end $$;

-- جديد: discount_limit وdiscount_pct
create or replace function app.alert_rules_of(t uuid) returns public.alert_rules
language plpgsql stable security definer set search_path = '' as $$
declare r public.alert_rules;
begin
  select * into r from public.alert_rules x where x.tenant_id = t;
  if not found then r := row(t, true, 10, 3, 10, 5, 3, 30, 16, 100, 10, 5)::public.alert_rules; end if;
  return r;
end $$;

create or replace function public.set_alert_rules(p_tenant uuid, p_rules jsonb) returns public.alert_rules
language plpgsql security definer set search_path = '' as $$
declare v_old public.alert_rules; v_new public.alert_rules;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.alert_rules (tenant_id) values (p_tenant) on conflict do nothing;
  select * into v_old from public.alert_rules x where x.tenant_id = p_tenant for update;
  begin
    v_new := jsonb_populate_record(v_old, p_rules - 'tenant_id');
    update public.alert_rules x set blind_count = v_new.blind_count, shortage_limit = v_new.shortage_limit, repeat_count = v_new.repeat_count, repeat_window = v_new.repeat_window,
      cancel_pct = v_new.cancel_pct, cancel_min = v_new.cancel_min, unpaid_minutes = v_new.unpaid_minutes, open_hours = v_new.open_hours, expense_limit = v_new.expense_limit,
      discount_limit = v_new.discount_limit, discount_pct = v_new.discount_pct
    where x.tenant_id = p_tenant returning * into v_new;
  exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid_rule';
  end;
  if to_jsonb(v_new) <> to_jsonb(v_old) then
    insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
    values (p_tenant, auth.uid(), 'update', 'rules', p_tenant::text, jsonb_build_object('old', to_jsonb(v_old), 'new', to_jsonb(v_new)));
    perform app.raise_alert(p_tenant, null, 'rules_changed', 'warn', auth.uid(), 'rules:' || gen_random_uuid(), jsonb_build_object('old', to_jsonb(v_old), 'new', to_jsonb(v_new)));
  end if;
  return v_new;
end $$;

-- جديد: شيل صنف بعد التجهيز، وطلب بمنيو قديم
create or replace function app.alert_from_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o record; v_kind text; v_sev text := 'warn';
begin
  v_kind := case
    when new.action in ('no_shift', 'late_cash', 'outside_shift', 'late_upload', 'old_price', 'price_mismatch', 'refund', 'old_menu') then new.action
    when new.action = 'payment_method' then 'method_change'
    when new.action = 'cancel' and new.data -> 'from' ->> 'status' in ('preparing', 'ready') then 'cancel_after_prep'
    when new.action = 'cancel' and (new.data ->> 'refunded')::boolean then 'refund'
    when new.action = 'edit' and (new.data ->> 'after_prep')::boolean and new.data -> 'removed' <> '[]' then 'item_removed' end;
  if v_kind is null then return new; end if;
  if v_kind in ('no_shift', 'price_mismatch', 'method_change', 'cancel_after_prep', 'item_removed') then v_sev := 'bad'; end if;
  select x.truck_id, x.number, x.total into o from public.orders x where x.id = new.entity_id::uuid;
  perform app.raise_alert(new.tenant_id, o.truck_id, v_kind, v_sev, new.actor, 'audit:' || new.id,
    new.data || jsonb_build_object('order_id', new.entity_id, 'number', o.number, 'total', o.total));
  return new;
end $$;

-- جديد: اختيارات آخر طلب، عشان «كرّر آخر طلب» يطلع زي ما هو
create or replace function public.customer_lookup(p_tenant uuid, p_plate text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'plate', c.plate, 'car_type', c.car_type, 'car_color', c.car_color,
    'phone', case when app.is_manager(p_tenant) then c.phone end, 'phone_hint', right(c.phone, 3),
    'orders_count', c.orders_count, 'total_paid', c.total_paid, 'last_order_at', c.last_order_at,
    'last_items', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.name, 'qty', i.qty, 'sugar', i.sugar, 'note', i.note, 'options', (select jsonb_agg(x.option_id order by x.n) from public.order_item_options x where x.order_item_id = i.id)) order by i.name)
      from public.order_items i
      where i.tenant_id = p_tenant and i.product_id is not null and i.order_id = (
        select o.id from public.orders o
        where o.tenant_id = p_tenant and o.customer_id = c.id and o.status <> 'cancelled' and app.can_see_truck(p_tenant, o.truck_id)
        order by o.created_at desc limit 1)
    ), '[]'::jsonb))
  from public.customers c
  where c.tenant_id = p_tenant and c.plate = app.normalize_plate(p_plate) and app.my_role(p_tenant) in ('owner', 'admin', 'runner')
$$;

create or replace function public.customers_snapshot(p_tenant uuid, p_limit int default 300)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.last_order_at desc nulls last), '[]'::jsonb) from (
    select c.id, c.plate, c.car_type, c.car_color, null::text as phone, right(c.phone, 3) as phone_hint, c.orders_count, c.total_paid, c.last_order_at,
      coalesce((
        select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.name, 'qty', i.qty, 'sugar', i.sugar, 'note', i.note, 'options', (select jsonb_agg(x.option_id order by x.n) from public.order_item_options x where x.order_item_id = i.id)) order by i.name)
        from public.order_items i
        where i.tenant_id = p_tenant and i.product_id is not null and i.order_id = (
          select o.id from public.orders o
          where o.tenant_id = p_tenant and o.customer_id = c.id and o.status <> 'cancelled' and app.can_see_truck(p_tenant, o.truck_id)
          order by o.created_at desc, o.device_created_at desc nulls last limit 1)
      ), '[]'::jsonb) as last_items
    from public.customers c
    where c.tenant_id = p_tenant and c.plate is not null and app.my_role(p_tenant) in ('owner', 'admin', 'runner')
    order by c.last_order_at desc nulls last
    limit least(greatest(coalesce(p_limit, 300), 1), 1000)
  ) x
$$;

-- جديد: الإجمالي يتغير بتعديل أو خصم قبل الدفع بس، والجاهز يرجع للمطبخ بعد التعديل
create or replace function app.guard_order_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role app.member_role := app.my_role(new.tenant_id);
begin
  if new.id <> old.id or new.tenant_id <> old.tenant_id or new.truck_id <> old.truck_id or new.number is distinct from old.number
     or new.created_by <> old.created_by or new.created_at <> old.created_at
     or new.business_day <> old.business_day or new.client_total is distinct from old.client_total or new.customer_id is distinct from old.customer_id
     or ((new.total, new.subtotal, new.discount_amount, new.cost_total) <> (old.total, old.subtotal, old.discount_amount, old.cost_total)
         and (old.payment_status <> 'unpaid' or old.status in ('delivered', 'cancelled')
              or (new.edited_at is not distinct from old.edited_at and (new.subtotal <> old.subtotal or new.cost_total <> old.cost_total or new.discount_amount = old.discount_amount))))
     or (old.payment_status <> 'unpaid' and (new.edited_at is distinct from old.edited_at or new.paid_at is distinct from old.paid_at or new.vat_amount <> old.vat_amount or new.vat_rate <> old.vat_rate)) then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  -- المتسلّم مقفول. الاستثناء الوحيد: مرتجع بعد التسليم (refund_order)
  if old.status in ('delivered', 'cancelled') and (new.status <> old.status or new.payment_status <> old.payment_status)
     and not (old.status = 'delivered' and new.status = 'delivered' and old.payment_status = 'paid' and new.payment_status::text = 'refunded' and new.refunded_at is not null) then
    raise exception 'order_closed';
  end if;

  if new.status <> old.status then
    if auth.uid() is not null then
      if v_role = 'kitchen' and not (old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready')) then
        raise exception 'kitchen_forbidden' using errcode = '42501';
      end if;
      if not ((old.status, new.status) in (('new','preparing'), ('preparing','ready'), ('new','ready'), ('ready','delivered'))
              or new.status = 'cancelled'
              or (old.status = 'ready' and new.status = 'preparing' and new.edited_at is distinct from old.edited_at)) then
        raise exception 'invalid_transition';
      end if;
    end if;
    if new.status = 'delivered' and new.payment_status <> 'paid' then raise exception 'deliver_requires_payment'; end if;
    if new.status = 'cancelled' then new.cancelled_at := now(); new.cancelled_by := auth.uid(); end if;
    if new.status = 'preparing' then new.preparing_at := coalesce(old.preparing_at, now()); end if;
    if new.status = 'ready' then new.ready_at := coalesce(old.ready_at, now()); end if;
    if new.status = 'delivered' then new.delivered_at := now(); end if;
  end if;
  return new;
end $$;

-- جديد: عدّ الإلغاءات بقى في watch_cancels
create or replace function public.cancel_order(p_order uuid, p_reason text, p_refund boolean) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_role app.member_role; v_paid boolean; v_refund boolean; v_num bigint;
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

  if v_refund then v_num := app.write_refund(o, v_reason); end if;

  update public.orders set status = 'cancelled', cancel_reason = v_reason,
    payment_status = case when v_refund then 'refunded' else o.payment_status::text end::app.payment_status
  where id = p_order returning * into o;
  update public.customers c set orders_count = greatest(0, c.orders_count - 1),
    total_paid = greatest(0, c.total_paid - case when v_refund then o.total else 0 end)
  where c.id = o.customer_id;
  perform app.log_order(o.tenant_id, o.id, 'cancel', jsonb_build_object('from', v_from,
    'to', jsonb_build_object('status', o.status, 'payment', o.payment_status, 'method', o.payment_method),
    'reason', v_reason, 'refunded', v_refund, 'credit_note', v_num));

  perform app.watch_cancels(o);
  perform app.watch_discounts(o.tenant_id, o.truck_id, o.created_by); -- الإلغاء بينقّص المبيعات
  return app.mask_order(o);
end $$;

-- جديد: طلب اتعدّل أو عليه خصم لازم الدفع ييجي بالمبلغ اللي الكاشير شافه
create or replace function public.pay_order(p_order uuid, p_parts jsonb) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_parts jsonb; v_vat record; v_shift uuid;
begin
  select * into o from public.orders x where x.id = p_order for update;
  if not found or not app.can_run_shift(o.tenant_id, o.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.payment_status <> 'unpaid' then
    -- نفس الدفعة اتبعتت تاني (دوستين، أو الرد ضاع): نرجّع نفس النتيجة
    if o.payment_status = 'paid' and o.total = 0 then return app.mask_order(o); end if; -- مفيش سطر نقارن بيه
    if o.payment_status = 'paid' and jsonb_typeof(p_parts) = 'array' and jsonb_array_length(p_parts) > 0 and not exists (
      select 1 from jsonb_array_elements(p_parts) x
      where not exists (select 1 from public.payments p where p.order_id = o.id and p.kind = 'sale' and p.id::text = lower(x ->> 'id') and p.method::text = x ->> 'method'
                        and (nullif(x ->> 'amount', '') is null or p.amount = (x ->> 'amount')::numeric))) then
      return app.mask_order(o);
    end if;
    raise exception 'already_paid';
  end if;
  if o.status = 'cancelled' then raise exception 'order_closed'; end if;

  if (o.edited_at is not null or o.discount_amount > 0) and jsonb_typeof(p_parts) = 'array' and exists (select 1 from jsonb_array_elements(p_parts) x where nullif(x ->> 'amount', '') is null) then
    raise exception 'payment_mismatch';
  end if;
  v_parts := app.clean_parts(o.tenant_id, o.total, p_parts);
  v_shift := case when exists (select 1 from jsonb_array_elements(v_parts) x where x ->> 'method' = 'cash' and (x ->> 'amount')::numeric > 0)
    then app.cash_shift(o.tenant_id, o.truck_id) else app.shift_at(o.tenant_id, o.truck_id, now()) end;
  perform app.write_sale(o, v_parts, now(), v_shift);
  select * into v_vat from app.vat_of(o.tenant_id, o.total);
  update public.orders set payment_status = 'paid', paid_at = now(), payment_method = (v_parts -> 0 ->> 'method')::app.payment_method,
    bank_account_id = (v_parts -> 0 ->> 'bank_account_id')::uuid, vat_rate = v_vat.rate, vat_amount = v_vat.amount
  where id = p_order returning * into o;
  update public.customers c set total_paid = c.total_paid + o.total where c.id = o.customer_id;
  perform app.log_order(o.tenant_id, o.id, 'payment', jsonb_build_object(
    'from', jsonb_build_object('status', o.status, 'payment', 'unpaid'),
    'to', jsonb_build_object('status', o.status, 'payment', 'paid', 'method', o.payment_method), 'parts', v_parts));
  return app.mask_order(o);
end $$;

-- جديد: الاختيارات والخصم و«خلص» (التسعير في app.price_items)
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

  if v_real < now() - interval '24 hours' then
    perform app.log_order(p_tenant, v_id, 'late_upload', jsonb_build_object('device_at', v_device, 'counted_at', v_at, 'total', v_total, 'paid', v_parts is not null));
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

-- جديد: الخصومات سطر لوحده، والصنف اللي اتشال بعد التجهيز هدر
create or replace function public.profit_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
  void as ( -- اتلغى، أو اترجعت فلوسه بعد التسليم، في الفترة
    select * from public.orders x where x.tenant_id = p_tenant
      and ((x.cancelled_at >= v_a and x.cancelled_at < v_b) or (x.refunded_at >= v_a and x.refunded_at < v_b)) and (p_truck is null or x.truck_id = p_truck)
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
      coalesce((select sum(cost_total) from void where coalesce(preparing_at, ready_at) is not null), 0)
        + coalesce((select sum(x.qty * x.unit_cost) from public.order_removals x
                    where x.tenant_id = p_tenant and x.wasted and x.at >= v_a and x.at < v_b and (p_truck is null or x.truck_id = p_truck)), 0) waste,
      coalesce((select sum(discount_amount) from sale), 0) - coalesce((select sum(discount_amount) from void where payment_status::text = 'refunded'), 0) discounts,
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
        select i.name, sum(i.qty) qty, round(sum(i.qty * i.unit_price * s.total / nullif(s.subtotal, 0)), 2) revenue,
          round(sum(i.qty * (coalesce(i.unit_price * s.total / nullif(s.subtotal, 0), 0) - i.unit_cost)), 2) profit
        from public.order_items i join sale s on s.id = i.order_id
        where i.tenant_id = p_tenant and s.status <> 'cancelled' and s.payment_status = 'paid' group by i.name order by 3 desc limit 8) t),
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
      from (select customer_id, count(*) n, sum(total) s from sale where customer_id is not null and status <> 'cancelled' and payment_status = 'paid' group by 1 order by 3 desc limit 5) x
      join public.customers c on c.id = x.customer_id),
    'expenses_by', (select coalesce(jsonb_object_agg(category, s), '{}'::jsonb) from (select category, sum(amount) s from ex group by 1) x),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object('day', g::date, 'revenue', coalesce(x.s, 0)) order by g), '[]'::jsonb)
      from generate_series(p_from, p_to, interval '1 day') g left join (select day, sum(amount) s from pay group by 1) x on x.day = g::date)
  ) into r from n;
  return r;
end $$;

-- جديد: الخصم متوزع على البنود بنفس التقريب التراكمي، واسم البند فيه اختياراته
create or replace function app.einvoice_payload(p_queue uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q public.einvoice_queue; l public.einvoice_links; i public.invoices; c public.credit_notes; o public.orders;
  v_at timestamp; v_total numeric; v_vat numeric; v_net numeric; v_sum numeric; v_lines jsonb; v_means text; v_reason text;
begin
  select * into strict q from public.einvoice_queue x where x.id = p_queue;
  select * into strict l from public.einvoice_links x where x.tenant_id = q.tenant_id;
  if q.credit_note_id is not null then
    select * into strict c from public.credit_notes x where x.id = q.credit_note_id;
  end if;
  select * into strict i from public.invoices x where x.id = coalesce(q.invoice_id, c.invoice_id);
  select * into strict o from public.orders x where x.tenant_id = i.tenant_id and x.id = i.order_id;
  v_total := coalesce(c.total, i.total);
  v_vat := coalesce(c.vat, i.vat);
  v_at := coalesce(c.issued_at, i.issued_at) at time zone 'Asia/Riyadh';
  if v_total is null or v_vat is null or i.vat_number is null or coalesce(trim(i.seller_name), '') = '' then raise exception 'einvoice_missing_data'; end if;
  if octet_length(i.seller_name) > 255 then raise exception 'einvoice_name_too_long'; end if; -- حد الـ QR
  if v_total <= 0 or v_vat <> round(v_total * 15 / 115, 2) then raise exception 'einvoice_vat_mismatch'; end if;
  -- إشعار دائن جزئي: محتاج بنود المرتجع نفسها، مش متوزعة. لحد ما يبقى فيه، نوقف ونبلّغ بدل ما نبعت رقم غلط
  if c.id is not null and (c.total, c.vat) is distinct from (i.total, i.vat) then raise exception 'einvoice_partial_credit'; end if;
  v_net := v_total - v_vat;

  select coalesce(sum(x.qty * x.unit_price), 0) into v_sum from public.order_items x where x.tenant_id = o.tenant_id and x.order_id = o.id;
  if v_sum <> o.subtotal or v_total <> o.total then raise exception 'einvoice_items_mismatch'; end if;
  select jsonb_agg(jsonb_build_object('id', y.n::text, 'name', y.name, 'qty', y.qty::text, 'net', app.money_text(y.net),
           'vat', app.money_text(round(y.net * 15 / 100, 2)), 'total', app.money_text(y.net + round(y.net * 15 / 100, 2))) order by y.n)
    into v_lines
  from (
    select x.n, x.name, x.qty, round(x.upto * v_net / v_sum, 2) - round((x.upto - x.amount) * v_net / v_sum, 2) net
    from (select z.name || coalesce(' (' || app.item_options(z.id) || ')', '') as name, z.qty, z.qty * z.unit_price amount, row_number() over w n, sum(z.qty * z.unit_price) over w upto
          from public.order_items z where z.tenant_id = o.tenant_id and z.order_id = o.id window w as (order by z.id)) x
  ) y;

  -- UNTDID 4461: كاش 10 · شبكة 48 · تحويل 42 · أكتر من طريقة 1
  -- (بعد أي تصحيح لطريقة الدفع اتعمل قبل الختم)
  select case when count(*) = 1 then
           case min(m.method) when 'cash' then '10' when 'card' then '48' when 'transfer' then '42' else '1' end else '1' end
    into v_means
  from (select p.method::text method from public.payments p
        where p.tenant_id = o.tenant_id and p.order_id = o.id and (p.kind = 'refund') = (c.id is not null)
        group by p.method having sum(p.amount) <> 0) m;
  if c.id is not null then
    select p.reason into v_reason from public.payments p
    where p.tenant_id = o.tenant_id and p.order_id = o.id and p.kind = 'refund' and p.reason is not null order by p.at desc limit 1;
    v_reason := coalesce(v_reason, o.cancel_reason, 'استرجاع المبلغ');
  end if;

  return jsonb_build_object(
    'kind', case when c.id is null then 'invoice' else 'credit_note' end,
    'number', case when c.id is null then i.number::text else 'CN-' || c.number end,
    'issueDate', to_char(v_at, 'YYYY-MM-DD'), 'issueTime', to_char(v_at, 'HH24:MI:SS'),
    'originalNumber', case when c.id is not null then i.number::text end, 'reason', v_reason, 'paymentMeans', v_means,
    'seller', jsonb_build_object('name', i.seller_name, 'vatNumber', i.vat_number, 'idScheme', l.seller_id_scheme, 'id', l.seller_id,
      'street', l.street, 'buildingNo', l.building_no, 'district', l.district, 'city', l.city, 'postalCode', l.postal_code),
    'lines', v_lines,
    'net', app.money_text(v_net), 'vat', app.money_text(v_vat), 'total', app.money_text(v_total));
end $$;

-- ---------- 8) صلاحيات الدوال ----------
revoke execute on function app.rows_immutable(), app.log_option_price(), app.seed_sugar(uuid), app.sync_has_sugar(uuid, uuid[]), app.price_items(uuid, jsonb, timestamptz, boolean, date),
  app.insert_items(uuid, uuid, jsonb, timestamptz), app.item_options(uuid), app.check_discount(uuid, uuid, numeric, jsonb, boolean), app.rediscount(uuid, uuid, numeric),
  app.after_discount(public.orders, public.order_discounts), app.watch_cancels(public.orders), app.watch_discounts(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.approve_discount(uuid, uuid, text, numeric, numeric, uuid, uuid) from public, anon, authenticated;
grant execute on function public.approve_discount(uuid, uuid, text, numeric, numeric, uuid, uuid) to service_role;
revoke execute on function public.save_option_group(uuid, jsonb), public.delete_option_group(uuid), public.set_product_groups(uuid, uuid[]), public.options_with_cost(uuid),
  public.set_sold_out(uuid, boolean), public.discount_limit(uuid), public.discount_order(uuid, jsonb), public.edit_order(uuid, jsonb, text) from public, anon;
grant execute on function public.save_option_group(uuid, jsonb), public.delete_option_group(uuid), public.set_product_groups(uuid, uuid[]), public.options_with_cost(uuid),
  public.set_sold_out(uuid, boolean), public.discount_limit(uuid), public.discount_order(uuid, jsonb), public.edit_order(uuid, jsonb, text) to authenticated;
