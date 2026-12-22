-- =====================================================================
-- المرحلة 8: أول استخدام. منيو جاهز بأسعار مثال، ومين راجع أسعاره
-- =====================================================================
alter type app.business_type add value if not exists 'ice_cream' before 'other';

-- السعر جاي من المنيو الجاهز وصاحب العربة لسه ما راجعهوش. البيع شغال عادي، والواجهة بتنبّه
alter table public.products add column sample_price boolean not null default false;
grant select (sample_price) on public.products to authenticated;

-- أي حفظ للسعر (حتى لو نفس الرقم) = اتراجع. العلامة دي للتنبيه بس، مالهاش أثر على البيع
create or replace function app.price_reviewed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.sample_price := false;
  return new;
end $$;
create trigger products_price_reviewed before update of price on public.products for each row execute function app.price_reviewed();

-- نفس القوالب القديمة + الآيس كريم، وكلها متعلّمة «سعر مثال»
create or replace function app.seed_menu(p_tenant uuid, p_type app.business_type) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  with menu (btype, cat_sort, cat, sort, name, price, has_sugar) as (values
    ('coffee', 1, 'قهوة حارة', 1, 'قهوة سعودية', 5.00, true),
    ('coffee', 1, 'قهوة حارة', 2, 'أمريكانو', 10.00, true),
    ('coffee', 1, 'قهوة حارة', 3, 'لاتيه', 14.00, true),
    ('coffee', 1, 'قهوة حارة', 4, 'كابتشينو', 14.00, true),
    ('coffee', 1, 'قهوة حارة', 5, 'سبانش لاتيه', 16.00, false),
    ('coffee', 2, 'قهوة باردة', 1, 'آيس لاتيه', 15.00, true),
    ('coffee', 2, 'قهوة باردة', 2, 'آيس سبانش لاتيه', 17.00, false),
    ('coffee', 2, 'قهوة باردة', 3, 'كولد برو', 16.00, true),
    ('tea_karak', 1, 'شاي وكرك', 1, 'كرك', 3.00, true),
    ('tea_karak', 1, 'شاي وكرك', 2, 'كرك زعفران', 5.00, true),
    ('tea_karak', 1, 'شاي وكرك', 3, 'شاي عدني', 3.00, true),
    ('tea_karak', 1, 'شاي وكرك', 4, 'شاي حليب', 3.00, true),
    ('tea_karak', 1, 'شاي وكرك', 5, 'شاي جمر', 4.00, true),
    ('tea_karak', 1, 'شاي وكرك', 6, 'شاي أخضر', 3.00, true),
    ('tea_karak', 2, 'سناكس', 1, 'كيكة', 4.00, false),
    ('tea_karak', 2, 'سناكس', 2, 'سمبوسة', 2.00, false),
    ('juice', 1, 'عصيرات', 1, 'برتقال', 10.00, false),
    ('juice', 1, 'عصيرات', 2, 'ليمون نعناع', 9.00, true),
    ('juice', 1, 'عصيرات', 3, 'مانجو', 12.00, false),
    ('juice', 1, 'عصيرات', 4, 'فراولة', 12.00, false),
    ('juice', 2, 'كوكتيلات', 1, 'كوكتيل فواكه', 14.00, false),
    ('juice', 2, 'كوكتيلات', 2, 'أفوكادو', 15.00, false),
    ('burger', 1, 'برجر', 1, 'برجر لحم', 22.00, false),
    ('burger', 1, 'برجر', 2, 'تشيز برجر', 25.00, false),
    ('burger', 1, 'برجر', 3, 'برجر دجاج', 20.00, false),
    ('burger', 2, 'جانبي', 1, 'بطاطس', 8.00, false),
    ('burger', 2, 'جانبي', 2, 'بطاطس بالجبن', 12.00, false),
    ('burger', 3, 'مشروبات', 1, 'مشروب غازي', 4.00, false),
    ('burger', 3, 'مشروبات', 2, 'ماء', 2.00, false),
    ('desserts', 1, 'حلا', 1, 'كنافة', 15.00, false),
    ('desserts', 1, 'حلا', 2, 'لقيمات', 12.00, false),
    ('desserts', 1, 'حلا', 3, 'وافل', 15.00, false),
    ('desserts', 1, 'حلا', 4, 'كريب نوتيلا', 16.00, false),
    ('desserts', 1, 'حلا', 5, 'تشيز كيك', 18.00, false),
    ('desserts', 2, 'مشروبات', 1, 'قهوة', 8.00, true),
    ('desserts', 2, 'مشروبات', 2, 'شاي', 3.00, true),
    ('ice_cream', 1, 'آيس كريم', 1, 'آيس كريم فانيلا', 8.00, false),
    ('ice_cream', 1, 'آيس كريم', 2, 'آيس كريم شوكولاتة', 8.00, false),
    ('ice_cream', 1, 'آيس كريم', 3, 'آيس كريم فراولة', 8.00, false),
    ('ice_cream', 1, 'آيس كريم', 4, 'آيس كريم مانجو', 9.00, false),
    ('ice_cream', 2, 'كاسات', 1, 'كاسة ميكس', 14.00, false),
    ('ice_cream', 2, 'كاسات', 2, 'ميلك شيك', 15.00, false),
    ('ice_cream', 3, 'مشروبات', 1, 'ماء', 2.00, false)
  ), mine as (select * from menu m where m.btype = p_type::text),
  cats as (
    insert into public.categories (tenant_id, name, sort)
    select distinct p_tenant, m.cat, m.cat_sort from mine m returning id, name
  )
  insert into public.products (tenant_id, category_id, name, price, cost, has_sugar, sort, sample_price)
  select p_tenant, c.id, m.name, m.price, round(m.price * 0.35, 2), m.has_sugar, m.sort, true
  from mine m join cats c on c.name = m.cat order by m.cat_sort, m.sort;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function app.seed_menu(uuid, app.business_type) from public, anon, authenticated;

-- «منيو جاهز»: لعربة منيوها فاضي بس، فدوستين ورا بعض ما ينزّلوهوش مرتين
create or replace function public.use_ready_menu(p_tenant uuid, p_type app.business_type) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.tenants t where t.id = p_tenant for update;
  if exists (select 1 from public.products p where p.tenant_id = p_tenant) then raise exception 'menu_not_empty'; end if;
  v_count := app.seed_menu(p_tenant, p_type);
  if v_count = 0 then raise exception 'unknown_menu'; end if;
  perform app.seed_sugar(p_tenant);
  -- لو مجموعة السكر موجودة من منيو قديم اتمسح: تتربط بالمنتجات الجديدة
  insert into public.product_option_groups (tenant_id, product_id, group_id)
  select p_tenant, p.id, (select o.group_id from public.options o join public.option_groups g on g.id = o.group_id
    where o.tenant_id = p_tenant and o.sugar is not null and o.active and g.active order by g.sort, g.id limit 1)
  from public.products p where p.tenant_id = p_tenant and p.has_sugar
    and exists (select 1 from public.options o join public.option_groups g on g.id = o.group_id where o.tenant_id = p_tenant and o.sugar is not null and o.active and g.active)
  on conflict do nothing;
  perform app.sync_has_sugar(p_tenant, array(select p.id from public.products p where p.tenant_id = p_tenant));
  return v_count;
end $$;

-- «الأسعار صحيحة»: يشيل علامة المثال من الكل. ما بيغيّرش أي سعر
create or replace function public.confirm_sample_prices(p_tenant uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  if not app.is_manager(p_tenant) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.products p set sample_price = false where p.tenant_id = p_tenant and p.sample_price;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.use_ready_menu(uuid, app.business_type), public.confirm_sample_prices(uuid), app.price_reviewed() from public, anon;
grant execute on function public.use_ready_menu(uuid, app.business_type), public.confirm_sample_prices(uuid) to authenticated;
