-- =====================================================================
-- iTruckz — الجداول الأساسية (المرحلة 0)
-- كل جدول فيه tenant_id، والحماية بـ RLS في الملف التالي.
-- =====================================================================

create extension if not exists pgcrypto;

create schema if not exists app;
grant usage on schema app to authenticated, anon, service_role;

-- ---------- الأنواع ----------
create type app.member_role as enum ('owner', 'admin', 'runner', 'kitchen');
create type app.tenant_status as enum ('trial', 'active', 'past_due', 'suspended');
create type app.plan_code as enum ('basic', 'pro', 'fleet');
create type app.order_status as enum ('new', 'preparing', 'ready', 'delivered', 'cancelled');
create type app.payment_status as enum ('unpaid', 'paid');
create type app.payment_method as enum ('later', 'cash', 'card', 'transfer');
create type app.sugar_level as enum ('normal', 'extra', 'stevia', 'none');
create type app.expense_category as enum ('fuel', 'gas', 'generator', 'location', 'salaries', 'supplies', 'maintenance', 'other');
create type app.business_type as enum ('coffee', 'tea_karak', 'juice', 'burger', 'desserts', 'other');

-- ---------- المنصة ----------
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------- العميل (العربة / صاحب الحساب) ----------
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$'),
  business_type app.business_type not null default 'other',
  plan app.plan_code not null default 'basic',
  status app.tenant_status not null default 'trial',
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  vat_number text,
  created_at timestamptz not null default now()
);

-- روابط محجوزة ما ينفع أحد ياخذها
create table public.reserved_slugs (slug text primary key);
insert into public.reserved_slugs (slug) values
  ('app'), ('www'), ('api'), ('admin'), ('mail'), ('help'), ('support'), ('status'),
  ('blog'), ('docs'), ('static'), ('assets'), ('cdn'), ('dev'), ('staging'), ('test'), ('itruckz');

create table public.trucks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);

-- الموظفين: كل موظف مستخدم في Supabase Auth مربوط بعميل واحد
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 60),
  role app.member_role not null,
  truck_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id)
);
create index on public.memberships (user_id);

-- الأجهزة المربوطة بعربة (دخول الموظف بالـ PIN يصير من جهاز مربوط فقط)
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  name text not null,
  token_hash text not null unique,
  created_by uuid references auth.users (id),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id)
);

-- ---------- المنيو ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  sort int not null default 0,
  unique (tenant_id, id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  category_id uuid,
  name text not null check (length(trim(name)) between 1 and 80),
  price numeric(10, 2) not null check (price >= 0),
  cost numeric(10, 2) not null default 0 check (cost >= 0),
  has_sugar boolean not null default false,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, category_id) references public.categories (tenant_id, id)
);

-- ---------- العملاء (السيارات) ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  plate text,
  car_type text,
  car_color text,
  phone text,
  orders_count int not null default 0,
  total_paid numeric(12, 2) not null default 0,
  last_order_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index customers_plate_uq on public.customers (tenant_id, plate) where plate is not null;
create index on public.customers (tenant_id, phone);

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  label text not null,
  account text not null,
  is_default boolean not null default false,
  unique (tenant_id, id)
);

-- ---------- الطلبات ----------
-- id يجي من الجهاز (UUID) عشان الرفع بعد انقطاع النت ما يكرر الطلب
create table public.orders (
  id uuid primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  number int,
  business_day date not null default (now() at time zone 'Asia/Riyadh')::date,
  customer_id uuid,
  car_type text,
  car_color text,
  plate text,
  phone text,
  note text,
  status app.order_status not null default 'new',
  payment_status app.payment_status not null default 'unpaid',
  payment_method app.payment_method not null default 'later',
  bank_account_id uuid,
  total numeric(12, 2) not null default 0 check (total >= 0),
  cost_total numeric(12, 2) not null default 0,
  created_by uuid not null references auth.users (id),
  device_created_at timestamptz,
  created_at timestamptz not null default now(),
  preparing_at timestamptz,
  ready_at timestamptz,
  paid_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id),
  cancel_reason text,
  unique (tenant_id, id),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id),
  foreign key (tenant_id, bank_account_id) references public.bank_accounts (tenant_id, id),
  check (status <> 'cancelled' or cancel_reason is not null)
);
create index on public.orders (tenant_id, truck_id, status);
create index on public.orders (tenant_id, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  order_id uuid not null,
  product_id uuid,
  name text not null,
  qty int not null check (qty > 0),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  unit_cost numeric(10, 2) not null default 0,
  sugar app.sugar_level,
  note text,
  foreign key (tenant_id, order_id) references public.orders (tenant_id, id) on delete cascade,
  foreign key (tenant_id, product_id) references public.products (tenant_id, id)
);
create index on public.order_items (tenant_id, order_id);

-- رقم الطلب اليومي لكل عربة
create table public.order_counters (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  business_day date not null,
  last_number int not null default 0,
  primary key (tenant_id, truck_id, business_day)
);

-- ---------- الحسابات ----------
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  opened_by uuid not null references auth.users (id),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  expected_cash numeric(12, 2),
  counted_cash numeric(12, 2),
  note text,
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid,
  category app.expense_category not null,
  amount numeric(12, 2) not null check (amount > 0),
  note text,
  spent_on date not null default (now() at time zone 'Asia/Riyadh')::date,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id)
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  truck_id uuid not null,
  name text not null,
  lat double precision,
  lng double precision,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  foreign key (tenant_id, truck_id) references public.trucks (tenant_id, id)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb,
  at timestamptz not null default now()
);
create index on public.audit_log (tenant_id, at desc);

-- ---------- الاشتراكات ----------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  plan app.plan_code not null,
  period_start date not null,
  period_end date not null check (period_end > period_start),
  amount numeric(10, 2) not null,
  method text not null,
  reference text,
  activated_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  order_id uuid not null,
  number bigint not null,
  qr_tlv text,
  issued_at timestamptz not null default now(),
  unique (tenant_id, number),
  foreign key (tenant_id, order_id) references public.orders (tenant_id, id)
);
