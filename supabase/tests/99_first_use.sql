-- المرحلة 8: المنيو الجاهز وعلامة «سعر مثال»
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

insert into auth.users (id, email) select ('8f000000-0000-0000-0000-00000000000' || n)::uuid, n || '@first.test' from generate_series(1, 5) n;
select tests.login('8f000000-0000-0000-0000-000000000002');
select public.create_tenant('عربة الجار', 'first-b', 'other', 'الجار');
select tests.login('8f000000-0000-0000-0000-000000000001');
select public.create_tenant('عربة أول مرة', 'first-a', 'other', 'المالك');
create temp table f as select (select id from public.tenants where slug = 'first-a') a, (select id from public.tenants where slug = 'first-b') b,
  (select k.id from public.trucks k join public.tenants t on t.id = k.tenant_id where t.slug = 'first-a') k;
grant select on f to authenticated;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id) select a, '8f000000-0000-0000-0000-000000000003', 'مندوب', 'runner', k from f;
insert into public.memberships (tenant_id, user_id, display_name, role, truck_id) select a, '8f000000-0000-0000-0000-000000000004', 'مطبخ', 'kitchen', k from f;
insert into public.memberships (tenant_id, user_id, display_name, role) select a, '8f000000-0000-0000-0000-000000000005', 'أدمن', 'admin' from f;

-- مين يقدر
set role authenticated;
select tests.throws($$select public.use_ready_menu((select b from f), 'burger')$$, 'المالك ما ينزّل منيو عند عربة ثانية');
select tests.throws($$select public.confirm_sample_prices((select b from f))$$, 'ولا يأكد أسعارها');
select tests.login('8f000000-0000-0000-0000-000000000003');
select tests.throws($$select public.use_ready_menu((select a from f), 'burger')$$, 'المندوب ما ينزّل منيو');
select tests.throws($$select public.confirm_sample_prices((select a from f))$$, 'المندوب ما يأكد الأسعار');
select tests.login('8f000000-0000-0000-0000-000000000004');
select tests.throws($$select public.use_ready_menu((select a from f), 'burger')$$, 'المطبخ ما ينزّل منيو');

-- الأدمن
select tests.login('8f000000-0000-0000-0000-000000000005');
select tests.throws($$select public.use_ready_menu((select a from f), 'other')$$, 'نوع من غير منيو جاهز يترفض');
select tests.ok(tests.cnt($$select 1 from public.categories where tenant_id = (select a from f)$$) = 0, 'والرفض ما ساب تصنيفات');
select tests.ok(public.use_ready_menu(a, 'ice_cream') = 7, 'منيو الآيس كريم نزل') from f;
select tests.ok(tests.cnt($$select 1 from public.products where tenant_id = (select a from f) and sample_price and category_id is not null and price > 0$$) = 7, 'كل الأسعار متعلّمة مثال، وكل منتج في تصنيفه');
select tests.throws($$select public.use_ready_menu((select a from f), 'ice_cream')$$, 'دوستين ورا بعض ما ينزّلوهوش مرتين');
select tests.ok(tests.cnt($$select 1 from public.products where tenant_id = (select b from f)$$) = 0, 'العربة الثانية ما اتلمستش');

-- البيع شغال على سعر المثال (الواجهة بتنبّه بس)
select tests.login('8f000000-0000-0000-0000-000000000003');
select tests.ok(((select public.place_order(a, jsonb_build_object('id', gen_random_uuid(), 'truck_id', k, 'payment_method', 'later',
  'items', jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where tenant_id = a and name = 'ميلك شيك'), 'qty', 1))))).total) = 15, 'أول طلب على المنيو الجاهز') from f;

-- المراجعة: حفظ السعر، حتى لو نفس الرقم. والإيقاف مش مراجعة
select tests.login('8f000000-0000-0000-0000-000000000001');
update public.products set price = 8 where tenant_id = (select a from f) and name = 'آيس كريم فانيلا';
update public.products set active = false where tenant_id = (select a from f) and name = 'ماء';
select tests.ok(not (select sample_price from public.products where tenant_id = a and name = 'آيس كريم فانيلا'), 'حفظ نفس السعر = راجعه') from f;
select tests.ok((select sample_price from public.products where tenant_id = a and name = 'ماء'), 'إيقاف منتج مش مراجعة لسعره') from f;
reset role;
create temp table before_prices as select id, price, cost from public.products where tenant_id = (select a from f);
set role authenticated;
select tests.ok(public.confirm_sample_prices(a) = 6, '«الأسعار صحيحة» شالت الباقي') from f;
reset role;
select tests.ok(not exists (select 1 from public.products p join before_prices x using (id) where (p.price, p.cost) is distinct from (x.price, x.cost)), 'ومن غير ما تغيّر أي سعر أو تكلفة');
select tests.ok(public.confirm_sample_prices(a) = 0, 'مرة ثانية ما تعمل شي') from f;
reset role;

-- كل نوع عنده منيو سليم، والسكر مربوط حتى لو مجموعته من منيو قديم
select tests.login('8f000000-0000-0000-0000-000000000002');
do $$ declare x app.business_type; v uuid := (select b from f); begin
  foreach x in array array['coffee', 'tea_karak', 'juice', 'burger', 'desserts', 'ice_cream', 'tea_karak']::app.business_type[] loop
    delete from public.products where tenant_id = v; delete from public.categories where tenant_id = v;
    perform public.use_ready_menu(v, x);
    if exists (select 1 from public.products p where p.tenant_id = v and p.has_sugar <> exists (select 1 from public.product_option_groups l join public.options o on o.group_id = l.group_id where l.product_id = p.id and o.sugar is not null and o.active)) then
      raise exception 'FAIL: % فيه منتج سكره مش مربوط', x; end if;
    if (select count(*) from public.option_groups where tenant_id = v and active) > 1 then raise exception 'FAIL: مجموعة السكر اتكررت'; end if;
  end loop;
  if not exists (select 1 from public.products where tenant_id = v and has_sugar) then raise exception 'FAIL: الكرك من غير سكر'; end if;
  raise notice 'ok  كل الأنواع تنزل، والسكر مربوط مرة وحدة';
end $$;

-- التسجيل: القالب متعلّم مثال، والمنتج اللي المالك يضيفه بنفسه لا
insert into auth.users (id, email) values ('8f000000-0000-0000-0000-000000000009', '9@first.test');
select tests.login('8f000000-0000-0000-0000-000000000009');
select public.create_tenant('آيس', 'first-c', 'ice_cream', 'المالك');
insert into public.products (tenant_id, name, price) select id, 'صنفي', 5 from public.tenants where slug = 'first-c';
select tests.ok(tests.cnt($$select 1 from public.products p join public.tenants t on t.id = p.tenant_id where t.slug = 'first-c' and p.sample_price$$) = 7
  and tests.cnt($$select 1 from public.products p join public.tenants t on t.id = p.tenant_id where t.slug = 'first-c' and not p.sample_price$$) = 1, 'التسجيل بمنيو آيس كريم مثال، وصنفه بنفسه مش مثال');
\o
\echo ALL FIRST USE TESTS PASSED
