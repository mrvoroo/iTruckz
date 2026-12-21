-- =====================================================================
-- المرحلة 5: قلب الربط مع «فاتورة» (هيئة الزكاة والضريبة والجمارك)
-- مقفول افتراضياً: من غير صف «active» في einvoice_links ما يدخلش الطابور ولا فاتورة.
-- الأرقام كلها بتتحسب هنا. السيرفر (TS) بيكتب الـ XML ويوقّعه ويبعته بس.
-- المصدر: XML Implementation Standard v1.2 وSecurity Features v1.2 (الروابط في docs/ZATCA.md)
-- =====================================================================

-- ---------- 1) الجداول ----------
create table public.einvoice_links (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  unit_id uuid not null default gen_random_uuid(), -- وحدة إصدار واحدة = سلسلة واحدة (ICV وPIH). بتتغير مع تغيير البيئة
  state text not null default 'pending' check (state in ('pending', 'active', 'paused')),
  environment text not null check (environment in ('sandbox', 'simulation', 'production')),
  provider text not null default 'zatca' check (provider ~ '^[a-z0-9_-]{2,30}$'),
  -- BR-KSA-08 وBR-KSA-09 وBR-KSA-37 وBR-KSA-66
  seller_id_scheme text not null default 'CRN' check (seller_id_scheme in ('CRN', 'MOM', 'MLS', '700', 'SAG', 'OTH')),
  seller_id text not null check (seller_id ~ '^[a-zA-Z0-9]{1,30}$'),
  street text not null check (street ~ '[^[:space:]]' and length(street) <= 127),
  building_no text not null check (building_no ~ '^[0-9]{4}$'),
  district text not null check (district ~ '[^[:space:]]' and length(district) <= 127),
  city text not null check (city ~ '[^[:space:]]' and length(city) <= 127),
  postal_code text not null check (postal_code ~ '^[0-9]{5}$'),
  last_icv bigint not null default 0,
  -- أول فاتورة: القيمة الثابتة في BR-KSA-26 (‏base64 لـ SHA-256 بتاع "0")
  last_hash text not null default 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==',
  linked_at timestamptz,
  updated_at timestamptz not null default now()
);

-- المفتاح الخاص والشهادة والسر: نص مشفّر AES-256-GCM من السيرفر. الداتابيز ما عندهاش مفتاح الفك
create table public.einvoice_keys (
  tenant_id uuid primary key references public.einvoice_links (tenant_id) on delete cascade,
  unit_id uuid not null,
  sealed text not null check (sealed ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'), -- نص مش مشفّر يترفض
  updated_at timestamptz not null default now()
);

alter table public.credit_notes add constraint credit_notes_tenant_id_uq unique (tenant_id, id);

create table public.einvoice_queue (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  unit_id uuid not null,
  invoice_id uuid,
  credit_note_id uuid,
  -- queued: لسه ما اتختمتش · sealed: اتختمت ومستنية الإبلاغ · reported/warned: وصلت · rejected: الهيئة رفضتها
  -- blocked: بياناتها فيها مشكلة · replaced: طلع بدالها نسخة متصلحة · cancelled: بيئة تجربة اتقفلت
  status text not null default 'queued' check (status in ('queued', 'sealed', 'reported', 'warned', 'rejected', 'blocked', 'replaced', 'cancelled')),
  uuid uuid,
  icv bigint,
  pih text,
  hash text,
  xml text,
  qr text,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  lock_token uuid,
  locked_until timestamptz,
  http_status int,
  last_error text,
  due_at timestamptz not null, -- الإبلاغ خلال 24 ساعة من الإصدار
  created_at timestamptz not null default now(),
  sealed_at timestamptz,
  done_at timestamptz,
  check (num_nonnulls(invoice_id, credit_note_id) = 1),
  check (num_nonnulls(uuid, icv, pih, hash, xml, qr, sealed_at) in (0, 7)),
  check (status not in ('sealed', 'reported', 'warned', 'rejected') or hash is not null),
  unique (unit_id, icv),
  unique (uuid),
  foreign key (tenant_id, invoice_id) references public.invoices (tenant_id, id),
  foreign key (tenant_id, credit_note_id) references public.credit_notes (tenant_id, id)
);
create unique index einvoice_queue_invoice_uq on public.einvoice_queue (invoice_id) where status not in ('replaced', 'cancelled');
create unique index einvoice_queue_credit_uq on public.einvoice_queue (credit_note_id) where status not in ('replaced', 'cancelled');
create index einvoice_queue_open_idx on public.einvoice_queue (next_attempt_at, seq) where status in ('queued', 'sealed');
create index einvoice_queue_tenant_idx on public.einvoice_queue (tenant_id, status);

alter table public.einvoice_links enable row level security;
alter table public.einvoice_keys enable row level security;
alter table public.einvoice_queue enable row level security;
-- ولا policy: ما حدش يقرا الجداول دي مباشر، ولا حتى service_role. كله من الدوال تحت
revoke all on public.einvoice_links, public.einvoice_keys, public.einvoice_queue from public, anon, authenticated, service_role;

-- المختوم ما يتغيرش ولا يتمسح (السلسلة تتكسر). الاستثناء: مسح العميل كله
create or replace function app.einvoice_queue_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.tenants t where t.id = old.tenant_id) then return old; end if;
    raise exception 'einvoice_immutable' using errcode = '42501';
  end if;
  if (new.tenant_id, new.unit_id, new.seq, new.due_at) is distinct from (old.tenant_id, old.unit_id, old.seq, old.due_at)
     or new.invoice_id is distinct from old.invoice_id or new.credit_note_id is distinct from old.credit_note_id
     or (old.hash is not null and (new.uuid, new.icv, new.pih, new.hash, new.xml, new.qr, new.sealed_at)
         is distinct from (old.uuid, old.icv, old.pih, old.hash, old.xml, old.qr, old.sealed_at)) then
    raise exception 'einvoice_immutable' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger einvoice_queue_no_change before update or delete on public.einvoice_queue for each row execute function app.einvoice_queue_guard();

-- ---------- 2) الدخول للطابور ----------
-- الفاتورة من غير رقم ضريبي (عربة مش مسجلة) ما تدخلش أبداً، ولا اللي إجماليها صفر. «paused» بتدخل وتستنى.
-- for share: بيع مفتوح وقت تغيير البيئة ما يتحطش على الوحدة القديمة ويضيع
create or replace function app.einvoice_enqueue() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_unit uuid; v_vat text;
begin
  select l.unit_id into v_unit from public.einvoice_links l where l.tenant_id = new.tenant_id and l.state in ('active', 'paused') for share;
  if v_unit is null or coalesce(new.total, 0) <= 0 then return null; end if;
  if tg_table_name = 'invoices' then
    if new.vat_number is null then return null; end if;
    insert into public.einvoice_queue (tenant_id, unit_id, invoice_id, due_at) values (new.tenant_id, v_unit, new.id, new.issued_at + interval '24 hours');
  else
    select i.vat_number into v_vat from public.invoices i where i.tenant_id = new.tenant_id and i.id = new.invoice_id;
    if v_vat is null then return null; end if;
    insert into public.einvoice_queue (tenant_id, unit_id, credit_note_id, due_at) values (new.tenant_id, v_unit, new.id, new.issued_at + interval '24 hours');
  end if;
  return null;
end $$;
create trigger invoices_einvoice after insert on public.invoices for each row execute function app.einvoice_enqueue();
create trigger credit_notes_einvoice after insert on public.credit_notes for each row execute function app.einvoice_enqueue();

-- الشهادة طالعة على الرقم الضريبي: ما يتغيرش ولا يتمسح والربط شغال، وإلا كل فاتورة بعده تترفض
create or replace function app.einvoice_guard_vat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.einvoice_links l where l.tenant_id = new.id and l.state in ('active', 'paused')) then
    raise exception 'vat_number_linked';
  end if;
  return new;
end $$;
create trigger tenants_einvoice_vat before update of vat_number on public.tenants for each row
  when (old.vat_number is distinct from new.vat_number) execute function app.einvoice_guard_vat();

-- ---------- 3) أرقام المستند ----------
create or replace function app.money_text(n numeric) returns text
language sql immutable set search_path = '' as $$ select to_char(n, 'FM9999999999990.00') $$;

-- الأسعار عندنا شاملة الضريبة. صافي الفاتورة = الإجمالي − الضريبة المتخزنة، ومتوزع على البنود بالتقريب التراكمي:
-- مجموع البنود = الصافي بالهللة (BR-CO-10)، والسعر «لكل كمية البند» فالضرب مظبوط (BR-KSA-EN16931-11)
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
  if v_sum <> v_total then raise exception 'einvoice_items_mismatch'; end if;
  select jsonb_agg(jsonb_build_object('id', y.n::text, 'name', y.name, 'qty', y.qty::text, 'net', app.money_text(y.net),
           'vat', app.money_text(round(y.net * 15 / 100, 2)), 'total', app.money_text(y.net + round(y.net * 15 / 100, 2))) order by y.n)
    into v_lines
  from (
    select x.n, x.name, x.qty, round(x.upto * v_net / v_total, 2) - round((x.upto - x.amount) * v_net / v_total, 2) net
    from (select z.name, z.qty, z.qty * z.unit_price amount, row_number() over w n, sum(z.qty * z.unit_price) over w upto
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

-- ---------- 4) دوال السيرفر (service_role بس) ----------
create or replace function public.einvoice_save_link(p_tenant uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.einvoice_links; v_env text := p ->> 'environment';
begin
  select * into l from public.einvoice_links x where x.tenant_id = p_tenant for update;
  if not found then
    insert into public.einvoice_links (tenant_id, environment, provider, seller_id_scheme, seller_id, street, building_no, district, city, postal_code)
    values (p_tenant, v_env, coalesce(p ->> 'provider', 'zatca'), coalesce(p ->> 'seller_id_scheme', 'CRN'), p ->> 'seller_id',
            p ->> 'street', p ->> 'building_no', p ->> 'district', p ->> 'city', p ->> 'postal_code');
  else
    if v_env is not null and v_env <> l.environment then
      -- بيئة جديدة = وحدة جديدة وسلسلة من الأول ومفاتيح جديدة. فواتير التجربة ما تتبعتش للتشغيل
      if l.environment = 'production' and exists (select 1 from public.einvoice_queue q where q.unit_id = l.unit_id and q.status in ('queued', 'sealed', 'rejected', 'blocked')) then
        raise exception 'einvoice_unfinished';
      end if;
      update public.einvoice_queue q set status = 'cancelled', lock_token = null, locked_until = null, done_at = now()
      where q.unit_id = l.unit_id and q.status in ('queued', 'sealed', 'blocked', 'rejected');
      delete from public.einvoice_keys k where k.tenant_id = p_tenant;
      update public.einvoice_links set environment = v_env, unit_id = gen_random_uuid(), state = 'pending', last_icv = 0, last_hash = default, linked_at = null
      where tenant_id = p_tenant;
    end if;
    update public.einvoice_links x set
      provider = coalesce(p ->> 'provider', x.provider), seller_id_scheme = coalesce(p ->> 'seller_id_scheme', x.seller_id_scheme),
      seller_id = coalesce(p ->> 'seller_id', x.seller_id), street = coalesce(p ->> 'street', x.street), building_no = coalesce(p ->> 'building_no', x.building_no),
      district = coalesce(p ->> 'district', x.district), city = coalesce(p ->> 'city', x.city), postal_code = coalesce(p ->> 'postal_code', x.postal_code), updated_at = now()
    where x.tenant_id = p_tenant;
  end if;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, auth.uid(), 'save_link', 'einvoice', p_tenant::text, jsonb_build_object('environment', coalesce(v_env, l.environment)));
end $$;

create or replace function public.einvoice_save_keys(p_tenant uuid, p_unit uuid, p_sealed text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- نفس الوحدة اللي اتشفّر عليها المفتاح، وإلا مفتاح بيئة قديمة يتحط على بيئة جديدة
  perform 1 from public.einvoice_links l where l.tenant_id = p_tenant and l.unit_id = p_unit for update;
  if not found then raise exception 'einvoice_unit_changed'; end if;
  insert into public.einvoice_keys (tenant_id, unit_id, sealed) values (p_tenant, p_unit, p_sealed)
  on conflict (tenant_id) do update set unit_id = excluded.unit_id, sealed = excluded.sealed, updated_at = now();
  update public.einvoice_queue q set next_attempt_at = now() where q.unit_id = p_unit and q.status in ('queued', 'sealed'); -- المفتاح اتصلح: ما نستناش
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id) values (p_tenant, auth.uid(), 'save_keys', 'einvoice', p_tenant::text);
end $$;

create or replace function public.einvoice_set_state(p_tenant uuid, p_state text) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.einvoice_links;
begin
  select * into l from public.einvoice_links x where x.tenant_id = p_tenant for update;
  if not found then raise exception 'einvoice_not_linked'; end if;
  if p_state not in ('active', 'paused') then raise exception 'einvoice_bad_state'; end if;
  if p_state = 'paused' and l.state = 'pending' then raise exception 'einvoice_bad_state'; end if;
  if p_state = 'active' then
    if not exists (select 1 from public.einvoice_keys k where k.tenant_id = p_tenant and k.unit_id = l.unit_id) then raise exception 'einvoice_keys_missing'; end if;
    if not exists (select 1 from public.tenants t where t.id = p_tenant and t.vat_number is not null) then raise exception 'vat_number_missing'; end if;
  end if;
  update public.einvoice_links set state = p_state, linked_at = coalesce(linked_at, case when p_state = 'active' then now() end), updated_at = now() where tenant_id = p_tenant;
  if p_state = 'active' then
    update public.einvoice_queue q set next_attempt_at = now() where q.unit_id = l.unit_id and q.status in ('queued', 'sealed');
  end if;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (p_tenant, auth.uid(), 'state', 'einvoice', p_tenant::text, jsonb_build_object('from', l.state, 'to', p_state, 'environment', l.environment));
end $$;

create or replace function public.einvoice_credentials(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('unitId', l.unit_id, 'environment', l.environment, 'provider', l.provider, 'sealed', k.sealed)
  from public.einvoice_links l left join public.einvoice_keys k on k.tenant_id = l.tenant_id and k.unit_id = l.unit_id
  where l.tenant_id = p_tenant
$$;

-- الشغلانة الجاية. الختم بالترتيب (واحدة في المرة لكل عربة)، والإبلاغ بأي ترتيب
create or replace function public.einvoice_next(p_lock_seconds int default 120) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.einvoice_queue; l public.einvoice_links; v_payload jsonb; v_token uuid := gen_random_uuid(); v_err text;
begin
  loop
    select x.* into q from public.einvoice_queue x
    join public.einvoice_links y on y.tenant_id = x.tenant_id and y.unit_id = x.unit_id and y.state = 'active'
    where x.status in ('queued', 'sealed') and x.next_attempt_at <= now() and (x.locked_until is null or x.locked_until < now())
      and (x.status = 'sealed' or not exists (
        select 1 from public.einvoice_queue e where e.unit_id = x.unit_id and e.status = 'queued' and e.seq < x.seq))
    order by x.next_attempt_at, x.seq limit 1 for update of x skip locked;
    if not found then return null; end if;
    v_payload := null; v_err := null;
    if q.status = 'queued' then
      begin
        v_payload := app.einvoice_payload(q.id);
      exception when raise_exception or no_data_found then v_err := sqlerrm;
      end;
      if v_err is not null then -- بيانات غلط: تتشال من الدور (ما خدتش رقم) وتظهر للمالك، والباقي يكمّل
        update public.einvoice_queue set status = 'blocked', last_error = v_err where id = q.id;
        continue;
      end if;
    end if;
    update public.einvoice_queue set lock_token = v_token, locked_until = now() + make_interval(secs => greatest(p_lock_seconds, 10)) where id = q.id;
    select * into l from public.einvoice_links x where x.tenant_id = q.tenant_id;
    return jsonb_build_object('id', q.id, 'token', v_token, 'tenantId', q.tenant_id, 'unitId', q.unit_id, 'attempts', q.attempts,
      'payload', v_payload, 'icv', (l.last_icv + 1)::text, 'pih', l.last_hash,
      'sealed', case when q.status = 'sealed' then jsonb_build_object('uuid', q.uuid, 'icv', q.icv::text, 'pih', q.pih, 'hash', q.hash, 'xml', q.xml, 'qr', q.qr) end);
  end loop;
end $$;

-- يثبّت المستند في السلسلة. بعد كده ما يتغيرش، وأي إعادة إرسال بتبعت نفس الـ XML بالظبط
create or replace function public.einvoice_seal(p_id uuid, p_token uuid, p_doc jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare q public.einvoice_queue; l public.einvoice_links; v_tenant uuid;
begin
  select x.tenant_id into v_tenant from public.einvoice_queue x where x.id = p_id;
  -- نفس ترتيب القفل بتاع save_link: الربط الأول وبعدين الطابور
  select * into l from public.einvoice_links x where x.tenant_id = v_tenant for update;
  select * into q from public.einvoice_queue x where x.id = p_id for update;
  if q.id is null or q.status <> 'queued' or q.lock_token is distinct from p_token then return false; end if;
  if l.unit_id is distinct from q.unit_id or l.state <> 'active'
     or (p_doc ->> 'icv')::bigint is distinct from l.last_icv + 1 or p_doc ->> 'pih' is distinct from l.last_hash then
    update public.einvoice_queue set lock_token = null, locked_until = null where id = q.id; -- ترجع للدور على طول
    return false;
  end if;
  if p_doc ->> 'hash' is null or p_doc ->> 'hash' !~ '^[A-Za-z0-9+/]{43}=$' then raise exception 'einvoice_bad_hash'; end if;
  update public.einvoice_queue set status = 'sealed', uuid = (p_doc ->> 'uuid')::uuid, icv = l.last_icv + 1, pih = l.last_hash,
    hash = p_doc ->> 'hash', xml = p_doc ->> 'xml', qr = p_doc ->> 'qr', sealed_at = now(), last_error = null where id = q.id;
  update public.einvoice_links set last_icv = l.last_icv + 1, last_hash = p_doc ->> 'hash' where tenant_id = q.tenant_id;
  return true;
end $$;

-- p_outcome: reported · warned · rejected (نهائي) · retry (يستنى ويرجع: 1، 2، 4 … لحد 60 دقيقة، من غير ما ييأس)
create or replace function public.einvoice_result(p_id uuid, p_token uuid, p_outcome text, p_http int default null, p_error text default null, p_retry_after int default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare q public.einvoice_queue;
begin
  if p_outcome is null or p_outcome not in ('reported', 'warned', 'rejected', 'retry') then raise exception 'einvoice_bad_outcome'; end if;
  select * into q from public.einvoice_queue x where x.id = p_id for update;
  if q.id is null or q.lock_token is distinct from p_token or q.status not in ('queued', 'sealed') then return false; end if;
  if p_outcome <> 'retry' and q.status <> 'sealed' then raise exception 'einvoice_not_sealed'; end if;
  update public.einvoice_queue set
    status = case when p_outcome = 'retry' then q.status else p_outcome end,
    attempts = q.attempts + 1, lock_token = null, locked_until = null, http_status = p_http, last_error = left(p_error, 4000),
    next_attempt_at = case when p_outcome = 'retry'
      then now() + make_interval(secs => greatest(60 * least(60, power(2, least(q.attempts, 6))::int), least(coalesce(p_retry_after, 0), 21600)))
      else q.next_attempt_at end,
    done_at = case when p_outcome <> 'retry' then now() end
  where id = q.id;
  if p_outcome = 'rejected' then
    insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
    values (q.tenant_id, auth.uid(), 'rejected', 'einvoice', q.id::text, jsonb_build_object('icv', q.icv, 'http', p_http));
  end if;
  return true;
end $$;

-- بعد تصليح السبب: نسخة جديدة برقم وUUID جديدين ونفس تاريخ البيع. القديمة تفضل في السلسلة زي ما هي
create or replace function public.einvoice_reissue(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q public.einvoice_queue; v_new uuid; v_unit uuid;
begin
  select l.unit_id into v_unit from public.einvoice_links l where l.tenant_id = (select x.tenant_id from public.einvoice_queue x where x.id = p_id) for share;
  select * into q from public.einvoice_queue x where x.id = p_id for update;
  if q.id is null or q.unit_id is distinct from v_unit or q.status not in ('rejected', 'blocked') then raise exception 'einvoice_not_rejected'; end if;
  update public.einvoice_queue set status = 'replaced' where id = q.id;
  insert into public.einvoice_queue (tenant_id, unit_id, invoice_id, credit_note_id, due_at)
  values (q.tenant_id, q.unit_id, q.invoice_id, q.credit_note_id, q.due_at) returning id into v_new;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (q.tenant_id, auth.uid(), 'reissue', 'einvoice', v_new::text, jsonb_build_object('replaces', q.id));
  return v_new;
end $$;

-- ---------- 5) حالة واحدة للمالك ----------
create or replace function public.einvoice_status(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.einvoice_links; r jsonb;
begin
  if not app.is_owner(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into l from public.einvoice_links x where x.tenant_id = p_tenant;
  if not found or l.linked_at is null then return jsonb_build_object('linked', false); end if;
  select jsonb_build_object('linked', true, 'environment', l.environment, 'paused', l.state = 'paused',
    'delivered', count(*) filter (where q.status in ('reported', 'warned') and q.unit_id = l.unit_id),
    'waiting', count(*) filter (where q.status in ('queued', 'sealed') and q.unit_id = l.unit_id),
    'overdue', count(*) filter (where q.status in ('queued', 'sealed') and q.unit_id = l.unit_id and q.due_at < now()),
    -- صف مفتوح على وحدة قديمة ما حدش هيبعته: يبان، ما يختفيش
    'problem', count(*) filter (where q.status in ('rejected', 'blocked') or (q.status in ('queued', 'sealed') and q.unit_id <> l.unit_id)),
    -- بيع عليه ضريبة من غير فاتورة: ما وصلش الهيئة، فما ينفعش نقول «كله وصل»
    'uninvoiced', (select count(*) from public.orders o where o.tenant_id = p_tenant and o.payment_status = 'paid' and o.vat_rate > 0 and o.total > 0
                   and o.paid_at >= l.linked_at and not exists (select 1 from public.invoices i where i.tenant_id = o.tenant_id and i.order_id = o.id)))
    into r
  from public.einvoice_queue q where q.tenant_id = p_tenant;
  return r;
end $$;

revoke execute on function app.einvoice_queue_guard(), app.einvoice_enqueue(), app.einvoice_guard_vat(), app.money_text(numeric), app.einvoice_payload(uuid) from public, anon, authenticated;
revoke execute on function public.einvoice_save_link(uuid, jsonb), public.einvoice_save_keys(uuid, uuid, text), public.einvoice_set_state(uuid, text),
  public.einvoice_credentials(uuid), public.einvoice_next(int), public.einvoice_seal(uuid, uuid, jsonb),
  public.einvoice_result(uuid, uuid, text, int, text, int), public.einvoice_reissue(uuid), public.einvoice_status(uuid) from public, anon, authenticated;
grant execute on function public.einvoice_save_link(uuid, jsonb), public.einvoice_save_keys(uuid, uuid, text), public.einvoice_set_state(uuid, text),
  public.einvoice_credentials(uuid), public.einvoice_next(int), public.einvoice_seal(uuid, uuid, jsonb),
  public.einvoice_result(uuid, uuid, text, int, text, int), public.einvoice_reissue(uuid) to service_role;
grant execute on function public.einvoice_status(uuid) to authenticated;
