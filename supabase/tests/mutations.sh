#!/usr/bin/env bash
# المرحلة 3: بنكسر قاعدة عمداً ونتأكد إن الاختبارات بتقف. لو اختبار عدّى على كود مكسور = الشبكة فيها خرم.
#   ./supabase/tests/mutations.sh      (بيعمل Postgres مؤقت، أو DATABASE_URL لسيرفر اختبار فاضي)
# كل كسر على نسخة لوحده من نفس الداتابيز، وبالتوازي. الكسر بيتطبق على آخر تعريف للدالة، فلو الدالة اتغيرت وما لقاش السطر بيقول.
set -euo pipefail
cd "$(dirname "$0")/../.."
W="$(mktemp -d)"; chmod 777 "$W"; trap 'rm -rf "$W"' EXIT
if [ -z "${DATABASE_URL:-}" ]; then
  PGBIN="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"; RUN=""; [ "$(id -u)" = "0" ] && RUN="runuser -u postgres --"
  $RUN "$PGBIN/initdb" -D "$W/data" -A trust -U postgres >/dev/null
  $RUN "$PGBIN/pg_ctl" -D "$W/data" -o "-p 54331 -k $W -c listen_addresses=127.0.0.1 -c max_connections=300 -c fsync=off" -l "$W/log" -w start >/dev/null
  trap '$RUN "$PGBIN/pg_ctl" -D "$W/data" -m immediate stop >/dev/null; rm -rf "$W"' EXIT
  DATABASE_URL="postgresql://postgres@127.0.0.1:54331/postgres"
fi
BASE="${DATABASE_URL%/*}"; Q=(psql -X -q -v ON_ERROR_STOP=1)

# الأساس: الجداول + اختباري العزل والثوابت (فيهم الدوال المساعدة)
"${Q[@]}" "$BASE/postgres" -c "create database mut_base"
"${Q[@]}" "$BASE/mut_base" -f supabase/tests/00_supabase_shim.sql
for f in supabase/migrations/*.sql; do "${Q[@]}" "$BASE/mut_base" -f "$f"; done
"${Q[@]}" "$BASE/mut_base" >/dev/null <<'SQL'
create schema mut;
-- يبدّل نص جوه آخر تعريف للدالة
create function mut.swap(p_fn text, p_from text, p_to text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn::regproc);
begin
  if strpos(d, p_from) = 0 then raise exception 'الكسر ما اتطبقش: «%» مش موجودة في %. حدّث mutations.sh', p_from, p_fn; end if;
  execute replace(d, p_from, p_to);
end $$;
SQL

# الاسم | الكسر | الاختبارات اللي المفروض تمسكه (قبلها دايماً 10 و11)
MUT=(
"rls|drop policy \"managers read\" on public.expenses; create policy \"managers read\" on public.expenses for select using (true)|98_access_matrix.sql"
"new_table|create table public.tips (id uuid primary key, tenant_id uuid not null, amount numeric)|98_access_matrix.sql"
"new_function|create function public.peek(p_tenant uuid) returns bigint language sql security definer set search_path = '' as 'select count(*) from public.orders where tenant_id = p_tenant'|98_access_matrix.sql"
"order_lock|select mut.swap('public.pay_order', 'for update', '')|race.sh"
"refund_lock|select mut.swap('public.refund_order', 'for update', '')|race.sh"
"shift_formula|select mut.swap('app.shift_numbers', '- m.handovers', '')|99_thief_simulation.sql"
"numbering|select mut.swap('public.place_order', 'set last_number = public.order_counters.last_number + 1', 'set last_number = (select coalesce(max(o.number), 0) + 1 from public.orders o where o.truck_id = v_truck and o.business_day = v_day)')|race.sh"
"idempotency|select mut.swap('public.place_order', 'where o.id = v_id', 'where o.id = v_id and false')|99_thief_simulation.sql"
"grant_update|grant update (payment_method) on public.orders to authenticated; grant select on public.orders to authenticated; create policy oops on public.orders for update using (app.can_see_truck(tenant_id, truck_id))|99_thief_simulation.sql"
"report_vat|select mut.swap('public.vat_report', 'e.src = ''void''', 'false')|98_reports.sql"
"report_vat_day|select mut.swap('public.vat_report', 'v_b := app.calendar_start(p_to + 1)', 'v_b := app.day_start(p_tenant, p_to + 1)')|98_reports.sql"
"stock_leak|select mut.swap('public.count_stock', 'return jsonb_build_object(''id'', p_id)', 'return jsonb_build_object(''id'', p_id, ''left'', 1)')|98_stock.sql"
"stock_twice|select mut.swap('public.waste_stock', 'where m.id = p_id', 'where false and m.id = p_id')|98_stock.sql"
"stock_partial|select mut.swap('public.count_stock', 'raise exception ''stock_count_incomplete''; end if;', 'null; end if;')|98_stock.sql"
"stock_undo|drop trigger expenses_stock_undo on public.expenses|98_stock.sql"
"stock_lock|create or replace function app.stock_lock(p_truck uuid) returns void language sql as 'select null::void'|race.sh"
"none||98_access_matrix.sql 98_food_truck_scenarios.sql 98_stock.sql 99_thief_simulation.sql race.sh"
)
check() { # يطبع أول سطر فشل، أو PASS
  local db="$1" sql="$2" f; shift 2
  [ -z "$sql" ] || "${Q[@]}" "$BASE/$db" -c "$sql" >/dev/null || { echo "BROKEN الكسر نفسه غلط"; return; }
  for f in 10_rls_isolation.sql 11_invariants.sql $*; do
    if [[ $f == *.sh ]]; then DATABASE_URL="$BASE/$db" "supabase/tests/$f" >"$W/$db.log" 2>&1 || { echo "$f: $(grep -m1 -E 'FAIL|ERROR' "$W/$db.log" | cut -c1-160)"; return; }
    else "${Q[@]}" "$BASE/$db" -f "supabase/tests/$f" >"$W/$db.log" 2>&1 || { echo "$f: $(grep -m1 -E 'FAIL|ERROR' -A1 "$W/$db.log" | tr '\n' ' ' | sed 's/^psql:[^ ]* ERROR: *//' | cut -c1-200)"; return; }
    fi
  done
  echo PASS
}
for m in "${MUT[@]}"; do "${Q[@]}" "$BASE/postgres" -c "create database mut_${m%%|*} template mut_base"; done
for m in "${MUT[@]}"; do IFS='|' read -r name sql tests <<< "$m"; check "mut_$name" "$sql" $tests > "$W/$name.res" 2>&1 & 
  while [ "$(jobs -rp | wc -l)" -ge 4 ]; do sleep 0.2; done; done; wait
bad=0
for m in "${MUT[@]}"; do name="${m%%|*}"; res="$(cat "$W/$name.res")"
  if [ "$name" = none ]; then [ "$res" = PASS ] && echo "ok  من غير كسر: الاختبارات ناجحة" || { echo "FAIL: من غير كسر والاختبارات فشلت: $res"; bad=1; }
  elif [[ "$res" == PASS || "$res" == *BROKEN* || -z "$res" ]]; then echo "FAIL: كسرنا $name وما حدش مسكه ($res)"; bad=1
  else echo "ok  $name اتمسك ← $res"; fi
done
[ $bad = 0 ] && echo "ALL MUTATIONS CAUGHT"; exit $bad
