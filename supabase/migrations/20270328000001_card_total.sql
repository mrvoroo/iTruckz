-- =====================================================================
-- إجمالي جهاز الشبكة مع تقفيل الوردية
-- الثغرة: مندوب ياخد كاش ويسجل الطلب «شبكة»: الدرج يطلع مظبوط والكاش في جيبه. المقارنة بإجمالي الجهاز بتكشفه
-- =====================================================================
-- null = ما اتكتبش (الورديات القديمة، أو سابه فاضي)
alter table public.shifts add column counted_card numeric(12, 2) check (counted_card >= 0);

-- المفروض على جهاز الشبكة في الوردية. تصحيح طريقة دفع لطلب من وردية تانية ما بيعدّيش على الجهاز النهارده
create or replace function app.shift_card(s public.shifts) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(p.amount), 0) from public.payments p
  where p.tenant_id = s.tenant_id and p.shift_id = s.id and p.method = 'card'
    and (p.kind <> 'correction' or exists (select 1 from public.payments o where o.tenant_id = s.tenant_id and o.order_id = p.order_id and o.kind = 'sale' and o.shift_id = s.id))
$$;
revoke execute on function app.shift_card(public.shifts) from public, anon, authenticated;

-- نسخة واحدة بس من الدالة: القديمة تتشال، والنداء من غير p_card لسه شغال
drop function public.close_shift(uuid, numeric, text);
create or replace function public.close_shift(p_shift uuid, p_counted numeric, p_note text default null, p_card numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.shifts; v_sum jsonb; v_expected numeric(12, 2); v_diff numeric(12, 2); v_now timestamptz; r public.alert_rules; v_who uuid; v_short int; v_card numeric(12, 2);
  -- المسجل شبكة والفرق للإدارة بس: المندوب بيقرا صف ورديته، فما يتحفظوش فيه. الكامل في السجل
  v_hide constant text[] := array['card', 'expected_card', 'card_difference'];
begin
  -- القفل بيستنى أي دفعة أو حركة درج لسه بتتسجل على الوردية
  select * into s from public.shifts x where x.id = p_shift for update;
  if not found or not app.can_run_shift(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.closed_at is not null then raise exception 'shift_closed'; end if;
  if p_counted is null or p_counted < 0 or p_counted > 1000000 then raise exception 'invalid_amount'; end if;
  if p_card < 0 or p_card > 1000000 then raise exception 'invalid_amount'; end if;
  p_counted := round(p_counted, 2);
  p_card := round(p_card, 2);
  v_now := clock_timestamp();
  v_sum := app.shift_numbers(s, v_now);
  v_expected := (v_sum ->> 'expected_cash')::numeric;
  v_diff := p_counted - v_expected;
  v_card := app.shift_card(s);
  v_sum := v_sum || jsonb_build_object('counted_cash', p_counted, 'difference', v_diff, 'expected_card', v_card, 'counted_card', p_card, 'card_difference', p_card - v_card);
  update public.shifts set closed_at = v_now, closed_by = auth.uid(), expected_cash = v_expected, counted_cash = p_counted, counted_card = p_card,
    note = nullif(trim(coalesce(p_note, '')), ''), summary = v_sum - v_hide
  where id = p_shift returning * into s;
  insert into public.audit_log (tenant_id, actor, action, entity, entity_id, data)
  values (s.tenant_id, auth.uid(), 'close', 'shift', s.id::text, v_sum);

  r := app.alert_rules_of(s.tenant_id);
  if abs(v_diff) > r.shortage_limit then
    perform app.raise_alert(s.tenant_id, s.truck_id, case when v_diff < 0 then 'shortage' else 'overage' end, case when v_diff < 0 then 'bad' else 'warn' end, s.opened_by, 'diff:' || s.id,
      jsonb_build_object('shift_id', s.id, 'difference', v_diff, 'expected_cash', v_expected, 'counted_cash', p_counted, 'closed_by', s.closed_by, 'note', s.note));
  end if;
  -- الجهاز ما بيغلطش في العدّ زي الكاش، فأي فرق من ريال وفوق يستاهل سؤال. ناقص = بيع كاش ممكن اتسجل شبكة والكاش اتاخد
  if p_card - v_card <= -1 then
    perform app.raise_alert(s.tenant_id, s.truck_id, 'card_short', 'bad', s.closed_by, 'card:' || s.id,
      jsonb_build_object('shift_id', s.id, 'difference', p_card - v_card, 'expected_card', v_card, 'counted_card', p_card, 'note', s.note));
  elsif p_card - v_card >= 1 then
    perform app.raise_alert(s.tenant_id, s.truck_id, 'card_over', 'warn', s.closed_by, 'card:' || s.id,
      jsonb_build_object('shift_id', s.id, 'difference', p_card - v_card, 'expected_card', v_card, 'counted_card', p_card, 'note', s.note));
  elsif p_card is null and v_card >= 1 and not app.is_owner(s.tenant_id) then
    -- من غيره اللي بيسرق يسيب الخانة فاضية وخلاص
    perform app.raise_alert(s.tenant_id, s.truck_id, 'card_uncounted', 'warn', s.closed_by, 'card:' || s.id,
      jsonb_build_object('shift_id', s.id, 'expected_card', v_card, 'note', s.note));
  end if;
  -- «ادفع بعدين» لسه مفتوح وقت التقفيل: ممكن فلوسه اتقبضت وما اتسجلتش
  if (v_sum ->> 'unpaid_count')::int > 0 then
    perform app.raise_alert(s.tenant_id, s.truck_id, 'unpaid_at_close', 'bad', auth.uid(), 'unpaid_close:' || s.id,
      jsonb_build_object('shift_id', s.id, 'count', v_sum -> 'unpaid_count', 'total', v_sum -> 'unpaid_total'));
  end if;
  -- عجز متكرر: أي عجز من ريال وفوق (حتى لو تحت حد التنبيه)، لأي حد فتح أو قفل، ما عدا المالك
  if v_diff <= -1 then
    for v_who in
      select distinct u from unnest(array[s.opened_by, s.closed_by]) u
      where not exists (select 1 from public.memberships m where m.tenant_id = s.tenant_id and m.user_id = u and m.role = 'owner') order by u
    loop
      select count(*) into v_short from (
        select x.counted_cash - x.expected_cash d from public.shifts x
        where x.tenant_id = s.tenant_id and x.closed_at is not null and v_who in (x.opened_by, x.closed_by)
          -- وردية فاضية ومظبوطة ما تتعدّش، عشان ما تزقّش العجز بره الحساب
          and (x.counted_cash <> x.expected_cash or exists (select 1 from public.payments p where p.tenant_id = x.tenant_id and p.shift_id = x.id and p.method = 'cash')) order by x.closed_at desc limit r.repeat_window) z where z.d <= -1;
      if v_short >= r.repeat_count then
        perform app.raise_alert(s.tenant_id, s.truck_id, 'repeat_shortage', 'bad', v_who, 'repeat:' || v_who || ':' || s.id,
          jsonb_build_object('shift_id', s.id, 'count', v_short, 'window', r.repeat_window));
      end if;
    end loop;
  end if;
  perform app.scan(s.tenant_id);
  return case when app.is_manager(s.tenant_id) then v_sum else v_sum - v_hide end;
end $$;
revoke execute on function public.close_shift(uuid, numeric, text, numeric) from public, anon;
grant execute on function public.close_shift(uuid, numeric, text, numeric) to authenticated;

create or replace function public.shift_summary(p_shift uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.shifts; n jsonb; v_late numeric(12, 2);
begin
  select * into s from public.shifts x where x.id = p_shift;
  if not found or not app.can_run_shift(s.tenant_id, s.truck_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if s.closed_at is null then
    n := app.shift_numbers(s, now());
    if app.is_manager(s.tenant_id) or not (app.alert_rules_of(s.tenant_id)).blind_count then return n; end if;
    -- العدّ قبل الرقم: المندوب يشوف اللي هو سجّله بس
    return jsonb_build_object('blind', true, 'opening_cash', n -> 'opening_cash', 'unpaid_count', n -> 'unpaid_count', 'unpaid_total', n -> 'unpaid_total',
      'cash_in', n -> 'cash_in', 'cash_expenses', n -> 'cash_expenses', 'handovers', n -> 'handovers');
  end if;
  -- مقفولة: الأرقام زي ما اتقفلت. الكاش اللي وقته جواها واترفع بعد التقفيل بيبان لوحده
  v_late := (app.shift_numbers(s, s.closed_at) ->> 'expected_cash')::numeric - s.expected_cash;
  return (s.summary - 'card') || jsonb_build_object('late_cash', v_late, 'corrected_difference', s.counted_cash - s.expected_cash - v_late,
    'handed_after', (select coalesce(sum(m.amount), 0) from public.cash_movements m where m.shift_id = s.id and m.after_close))
    || case when app.is_manager(s.tenant_id) then jsonb_build_object('corrected_card', app.shift_card(s), 'corrected_card_difference', s.counted_card - app.shift_card(s)) else '{}' end;
end $$;

-- «فلوسي فين؟»: كل وردية جنبها الشبكة المسجلة وإجمالي الجهاز
create or replace function public.cash_flow_report(p_tenant uuid, p_from date, p_to date, p_truck uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set work_mem = '32MB' as $$
declare r jsonb; v_a timestamptz; v_b timestamptz;
begin
  perform app.report_guard(p_tenant, p_from, p_to);
  v_a := app.day_start(p_tenant, p_from);
  v_b := app.day_start(p_tenant, p_to + 1);

  with pay as (
    select x.* from public.payments x where x.tenant_id = p_tenant and x.at >= v_a and x.at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  mv as (
    select x.* from public.cash_movements x where x.tenant_id = p_tenant and x.at >= v_a and x.at < v_b and (p_truck is null or x.truck_id = p_truck)
  ),
  sh as (select * from app.closed_shifts(p_tenant, v_a, v_b, p_truck)),
  op as ( -- كل وردية بدأت: كام كان في الدرج قبلها
    select s.opening_cash, d.cash before from public.shifts s
    left join lateral (select x.cash from app.drawers(p_tenant, s.opened_at, s.truck_id) x) d on true
    where s.tenant_id = p_tenant and s.opened_at >= v_a and s.opened_at < v_b and (p_truck is null or s.truck_id = p_truck)
  ),
  n as (
    select coalesce((select sum(cash) from app.drawers(p_tenant, v_a, p_truck)), 0) opening,
      coalesce((select sum(cash) from app.drawers(p_tenant, v_b, p_truck)), 0) closing,
      coalesce((select sum(amount) from pay where method = 'cash' and kind = 'sale' and shift_id is not null), 0) sales,
      coalesce((select sum(amount) from pay where method = 'cash' and kind = 'refund' and shift_id is not null), 0) refunds,
      coalesce((select sum(amount) from pay where method = 'cash' and kind = 'correction' and shift_id is not null), 0) corrections,
      coalesce((select sum(amount) from pay where method = 'cash' and shift_id is null), 0) outside,
      -- كاش اتباع بدون نت بين ورديتين ودخل درج اللي بعدها. لو الفترة خلصت بين البيعة وفتح الوردية: يطلع من هنا ويدخل هناك
      coalesce((select sum(p.amount) from public.payments p join public.shifts s on s.tenant_id = p_tenant and s.id = p.shift_id
        where p.tenant_id = p_tenant and p.method = 'cash' and p.at < v_a and s.opened_at >= v_a and s.opened_at < v_b and (p_truck is null or p.truck_id = p_truck)), 0)
      - coalesce((select sum(p.amount) from pay p join public.shifts s on s.tenant_id = p_tenant and s.id = p.shift_id where p.method = 'cash' and s.opened_at >= v_b), 0) carried,
      coalesce((select sum(opening_cash) from op where before is null), 0) first_float,
      coalesce((select sum(opening_cash - before) from op where before is not null), 0) opening_gaps,
      coalesce((select sum(amount) from mv where kind = 'in'), 0) added,
      coalesce((select -sum(amount) from mv where kind = 'expense'), 0) expenses,
      coalesce((select -sum(amount) from mv where kind = 'handover'), 0) handovers,
      coalesce((select sum(difference) from sh), 0) differences
  )
  select to_jsonb(n) || jsonb_build_object(
    'unexplained', n.closing - n.opening - n.sales - n.refunds - n.corrections - n.carried - n.first_float - n.opening_gaps - n.added - n.expenses - n.handovers - n.differences,
    'card', coalesce((select sum(amount) from pay where method = 'card'), 0),
    'transfer', coalesce((select sum(amount) from pay where method = 'transfer'), 0),
    'banks', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.bank_account_id, 'label', coalesce(b.label, 'بدون حساب'), 'account', right(b.account, 4), 'total', x.s, 'count', x.c) order by x.s desc), '[]'::jsonb)
      from (select bank_account_id, sum(amount) s, count(distinct order_id) c from pay where method = 'transfer' group by 1) x
      left join public.bank_accounts b on b.tenant_id = p_tenant and b.id = x.bank_account_id),
    'received', (
      select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(m.display_name, 'غير محدد'), 'total', x.s, 'count', x.c) order by x.s desc), '[]'::jsonb)
      from (select received_by, sum(amount) s, count(*) filter (where reverses is null) c from mv where kind = 'handover' group by 1) x
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = x.received_by where x.s <> 0),
    'drawers', (
      select coalesce(jsonb_agg(jsonb_build_object('truck', t.name, 'cash', d.cash, 'open', d.is_open, 'staff', m.display_name) order by t.created_at), '[]'::jsonb)
      from app.drawers(p_tenant, v_b, p_truck) d join public.trucks t on t.tenant_id = p_tenant and t.id = d.truck_id
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = d.staff),
    'shifts', (
      select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'truck', t.name, 'staff', coalesce(m.display_name, 'غير محدد'), 'closed_by', coalesce(c.display_name, 'غير محدد'),
        'opened_at', s.opened_at, 'closed_at', s.closed_at, 'expected', s.expected, 'counted', s.counted, 'difference', s.difference,
        'card', y.card, 'card_counted', z.counted_card, 'card_difference', z.counted_card - y.card) order by s.closed_at desc), '[]'::jsonb)
      from sh s join public.trucks t on t.tenant_id = p_tenant and t.id = s.truck_id
      join public.shifts z on z.tenant_id = p_tenant and z.id = s.id cross join lateral (select app.shift_card(z) card) y
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = s.opened_by
      left join public.memberships c on c.tenant_id = p_tenant and c.user_id = s.closed_by)
  ) into r from n;
  return r;
end $$;
