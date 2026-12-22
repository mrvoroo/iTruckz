#!/usr/bin/env bash
# المرحلة 3: التزامن بجلسات psql حقيقية. كل الجلسات بتقف على حاجز، وبعدين تنطلق في نفس اللحظة.
#   DATABASE_URL=… ./supabase/tests/race.sh     (بيتنادى من scripts/test-db.sh بعد اختبارات الـ SQL)
set -euo pipefail
: "${DATABASE_URL:?}"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
sys() { psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
fail() { echo "FAIL: $1"; exit 1; }
eq() { [ "$1" = "$2" ] || fail "$3 — المفروض «$2» والفعلي «$1»"; echo "ok  $3"; }

OWNER=99000000-0000-0000-0000-000000000001; RUNNER=99000000-0000-0000-0000-000000000002
as() { echo "select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"role\":\"authenticated\"}', false) \\g /dev/null
set role authenticated;"; }
one() { { as "$1"; echo "$2;"; } | psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1; }

# together: كل سطر في $W/jobs = «المستخدم|SQL». نتيجة السطر n في $W/out.n
add() { echo "$1|$2" >> "$W/jobs"; }
together() {
  local n=0 uid sql; rm -f "$W"/out.* "$W/go"; mkfifo "$W/go"
  psql "$DATABASE_URL" -XAtq < "$W/go" > "$W/gate" & local gate=$!
  exec 9> "$W/go"; echo "select pg_advisory_lock(990099);" >&9
  until [ -n "$(sys "select 1 from pg_locks where locktype = 'advisory' and objid = 990099 and database = (select oid from pg_database where datname = current_database()) and granted")" ]; do sleep 0.02; done
  while IFS='|' read -r uid sql; do n=$((n + 1))
    { as "$uid"; echo "select pg_advisory_lock_shared(990099) \\g /dev/null"; echo "select pg_advisory_unlock_shared(990099) \\g /dev/null"; echo "$sql;"; } \
      | psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 > "$W/out.$n" 2>&1 9>&- &
  done < "$W/jobs"
  local tries=0
  until [ "$(sys "select count(*) from pg_locks where locktype = 'advisory' and objid = 990099 and database = (select oid from pg_database where datname = current_database()) and not granted")" = "$n" ]; do
    tries=$((tries + 1)); [ $tries -lt 300 ] || { cat "$W"/out.*; fail "الجلسات ما وصلتش للحاجز"; }; sleep 0.02
  done
  echo "select pg_advisory_unlock(990099);" >&9; exec 9>&-
  wait; rm -f "$W/jobs"
  # أي خطأ مش من قواعد النظام (deadlock مثلاً) = فشل
  if grep -hE "deadlock|could not serialize|syntax error|does not exist" "$W"/out.*; then fail "خطأ تزامن"; fi
}
ok_count() { local c=0 f; for f in "$W"/out.*; do grep -q "ERROR" "$f" || c=$((c + 1)); done; echo $c; }

sys "insert into auth.users (id, email) values ('$OWNER', 'race-o@test'), ('$RUNNER', 'race-r@test')"
one $OWNER "select public.create_tenant('سباق', 'race-t', 'coffee', 'المالك')" > /dev/null
T=$(sys "select id from public.tenants where slug = 'race-t'"); K=$(sys "select id from public.trucks where tenant_id = '$T'")
P=$(sys "insert into public.products (tenant_id, name, price, cost) values ('$T', 'كرك', 10, 3) returning id")
sys "insert into public.memberships (tenant_id, user_id, display_name, role, truck_id) values ('$T', '$RUNNER', 'مندوب', 'runner', '$K')"
order() { echo "select (public.place_order('$T', jsonb_build_object('id', '$1', 'truck_id', '$K', 'plate', 'س ب ق 1', 'items', '[{\"product_id\": \"$P\"}]'::jsonb) || '${2:-{\}}')).number"; }
uuid() { cat /proc/sys/kernel/random/uuid; }

# 1) فتح الوردية من 10 أجهزة
for i in $(seq 5); do add $RUNNER "select (public.open_shift('$T', '$K', 100)).id"; add $OWNER "select (public.open_shift('$T', '$K', 7)).id"; done; together
eq "$(sys "select count(*) from public.shifts where truck_id = '$K'")" 1 "10 أجهزة فتحوا الوردية مع بعض: وردية واحدة"
shift_id() { sys "select id from public.shifts where truck_id = '$K' and closed_at is null"; }

# 2) نفس الطلب من 10 أجهزة. اللي اترفض يحاول تاني (زي ما الجهاز بيعمل)
ID=$(uuid); for i in $(seq 10); do add $RUNNER "$(order "$ID" '{"parts": [{"method": "cash"}]}')"; done; together
one $RUNNER "$(order "$ID")" > /dev/null
eq "$(sys "select (select count(*) from public.orders where id = '$ID') || ' ' || (select count(*) from public.order_items where order_id = '$ID') || ' ' || (select sum(amount) from public.payments where order_id = '$ID') || ' ' || (select orders_count || ' ' || total_paid from public.customers where tenant_id = '$T')")" \
  "1 1 10.00 1 10.00" "نفس الطلب من 10 أجهزة: طلب واحد ودفعة واحدة"

# 3) 20 جهاز × 5 طلبات: أرقام ورا بعض (من غير لوحة: صف العميل المشترك بيرتّبهم ويخبّي المشكلة)
for i in $(seq 20); do q=""; for j in $(seq 5); do q="$q$(order "$(uuid)" '{"plate": null, "parts": [{"method": "cash"}]}'); "; done; add $RUNNER "$q"; done; together
eq "$(ok_count)" 20 "20 جهاز بيطلبوا مع بعض: ولا طلب اترفض"
eq "$(sys "select count(*) || ' ' || min(number) || ' ' || max(number) || ' ' || count(distinct number) from public.orders where truck_id = '$K'")" "101 1 101 101" "أرقام الطلبات 1..101 من غير تكرار ولا فراغ"

# 4) نفس الطلب بيتدفع من 10 أجهزة
for r in 1 2 3; do
  ID=$(uuid); one $RUNNER "$(order "$ID")" > /dev/null
  for i in $(seq 5); do add $RUNNER "select (public.pay_order('$ID', '[{\"method\": \"cash\"}]')).id"; add $OWNER "select (public.pay_order('$ID', '[{\"method\": \"card\"}]')).id"; done; together
  eq "$(ok_count) $(sys "select count(*) || ' ' || sum(amount) from public.payments where order_id = '$ID'")" "1 1 10.00" "10 دفعات لنفس الطلب: واحدة بس ($r)"
  # الباقي لازم يترفض من القفل نفسه، مش من خط الدفاع اللي بعده
  eq "$(cat "$W"/out.* | grep ERROR | sort -u | sed 's/^psql:[^E]*//')" "ERROR:  already_paid" "والباقي اترفض بـ already_paid ($r)"
done

# 5) فاتورة: نفس الطلب 10 مرات، و15 طلب مختلف
for i in $(seq 10); do add $RUNNER "select (public.issue_invoice('$ID')).number"; done; together
eq "$(sys "select count(*) from public.invoices where tenant_id = '$T'") $(sort -u "$W"/out.* | wc -l)" "1 1" "10 إصدارات لنفس الطلب: فاتورة واحدة ونفس الرقم للكل"
for o in $(sys "select id from public.orders where truck_id = '$K' and id <> '$ID' order by number limit 15"); do add $RUNNER "select (public.issue_invoice('$o')).number"; done; together
eq "$(sys "select count(*) || ' ' || max(number) from public.invoices where tenant_id = '$T'")" "16 16" "15 فاتورة مع بعض: أرقام من غير فراغ"

# 6) مرتجع مرتين، وإلغاء مع دفع
for i in $(seq 8); do add $OWNER "select (public.cancel_order('$ID', 'x', true)).id"; done; together
eq "$(ok_count) $(sys "select count(*) || ' ' || sum(amount) from public.payments where order_id = '$ID' and kind = 'refund'") $(sys "select count(*) from public.credit_notes where tenant_id = '$T'")" "1 1 -10.00 1" "8 مرتجعات لنفس الطلب: مرتجع واحد وإشعار واحد"
ID=$(uuid); one $RUNNER "$(order "$ID" '{"parts": [{"method": "cash"}]}')" > /dev/null
one $RUNNER "select (public.advance_order('$ID', 'ready')).id; select (public.advance_order('$ID', 'delivered')).id" > /dev/null
for i in $(seq 8); do add $OWNER "select (public.refund_order('$ID', 'x')).id"; done; together
eq "$(sys "select count(*) || ' ' || sum(amount) from public.payments where order_id = '$ID' and kind = 'refund'")" "1 -10.00" "8 مرتجعات لطلب متسلّم: مرتجع واحد"
for r in 1 2 3; do
  ID=$(uuid); one $RUNNER "$(order "$ID")" > /dev/null
  for i in 1 2 3; do add $RUNNER "select (public.pay_order('$ID', '[{\"method\": \"cash\"}]')).id"; add $RUNNER "select (public.cancel_order('$ID', 'x', false)).id"; done; together
  eq "$(sys "select (status = 'cancelled' and payment_status = 'unpaid') <> (status = 'new' and payment_status = 'paid') from public.orders where id = '$ID'")" t "دفع وإلغاء في نفس اللحظة: يا ده يا ده ($r)"
done

# 7) التقفيل وسط الدفع: كل كاش جوه وردية واحدة، ورقم الوردية المقفولة = دفعاتها بالظبط.
# بيع بدأ قبل التقفيل وخلص بعده بيدخل الوردية المقفولة بعلامة late_cash (مقصود، وبيبان في الفرق المصحح)
for r in $(seq 8); do
  S=$(shift_id); [ -n "$S" ] || S=$(one $RUNNER "select (public.open_shift('$T', '$K', 0)).id")
  for i in $(seq 8); do ID=$(uuid); one $RUNNER "$(order "$ID")" > /dev/null; add $RUNNER "select (public.pay_order('$ID', '[{\"method\": \"cash\"}]')).id"; done
  add $RUNNER "$(order "$(uuid)" '{"parts": [{"method": "cash"}]}')"; add $RUNNER "select (public.add_cash_movement('$S', 'in', 3, null, 'x')).id"
  add $RUNNER "select public.close_shift('$S', 0)"; add $OWNER "select (public.open_shift('$T', '$K', 0)).id"; together
  bad=$(sys "select count(*) from public.payments where tenant_id = '$T' and method = 'cash' and shift_id is null")
  bad="$bad $(sys "select count(*) from public.shifts s where s.truck_id = '$K' and s.closed_at is not null and s.expected_cash <> s.opening_cash + (select coalesce(sum(amount), 0) from public.payments p where p.shift_id = s.id and method = 'cash'
    and not exists (select 1 from public.audit_log a where a.tenant_id = '$T' and a.action = 'late_cash' and a.entity_id = p.order_id::text)) + (select coalesce(sum(amount), 0) from public.cash_movements m where m.shift_id = s.id)")"
  [ "$bad" = "0 0" ] || fail "تقفيل وسط الدفع (دورة $r): كاش من غير وردية / وردية مش مطابقة = $bad"
done
echo "ok  تقفيل الوردية وسط 8 دفعات وبيع وحركة درج (8 مرات): كل ريال في وردية واحدة"

# 8) تسليم كاش وردية مقفولة من كذا جهاز: ما يعدّيش اللي اتعد
S=$(shift_id); [ -z "$S" ] || one $OWNER "select public.close_shift('$S', 0)" > /dev/null
S=$(one $OWNER "select (public.open_shift('$T', '$K', 100)).id"); one $OWNER "select public.close_shift('$S', 100)" > /dev/null
for i in $(seq 10); do add $OWNER "select (public.add_cash_movement('$S', 'handover', 30, null, null)).id"; done; together
eq "$(ok_count) $(sys "select sum(amount) from public.cash_movements where shift_id = '$S'")" "3 90.00" "10 تسليمات بـ 30 من 100: تلاتة بس"

# 9) المخزون: شراء مرتين، وبيع وهدر وعدّ وإلغاء في نفس اللحظة. الدفتر لازم يفضل مطابق ومن غير deadlock
P=$(sys "select id from public.products where tenant_id = '$T' order by created_at limit 1")
I=$(one $OWNER "select public.save_stock_item('$T', '{\"name\": \"أكواب\", \"pack_size\": 50, \"usage\": [{\"product_id\": \"$P\", \"qty\": 1}]}')")
bal() { sys "select coalesce(sum(qty), 0) from public.stock_moves where item_id = '$I'"; }
S=$(one $OWNER "select (public.open_shift('$T', '$K', 500)).id")
ID=$(uuid); for i in $(seq 10); do add $RUNNER "select public.buy_stock('$ID', '$K', '$I', 2, 40, true)"; done; together
eq "$(bal) $(sys "select count(*) || ' ' || sum(amount) from public.cash_movements where shift_id = '$S'")" "100 1 40.00" "10 دوسات على «اشتريت»: شراء واحد ومصروف واحد"
ID=$(uuid); for i in $(seq 10); do add $RUNNER "select public.waste_stock('$ID', '$K', '$I', 5, 'انكسر')"; done; together
eq "$(bal)" "95" "10 دوسات على «تلف»: خصم واحد"
ID=$(uuid); for i in $(seq 10); do add $RUNNER "$(order "$ID")"; done; together
Q=$(sys "select sum(qty) from public.order_items where order_id = '$ID'")
eq "$(bal)" "$((95 - Q))" "نفس الطلب 10 مرات: خصم مرة واحدة"
for i in $(seq 8); do add $RUNNER "select (public.cancel_order('$ID', 'x', false)).id"; done; together
eq "$(bal)" "95" "8 إلغاءات لنفس الطلب: رجوع مرة واحدة"
for r in $(seq 5); do
  S=$(shift_id); [ -n "$S" ] || S=$(one $OWNER "select (public.open_shift('$T', '$K', 500)).id")
  C=$(uuid); one $RUNNER "$(order "$C")" > /dev/null
  for i in $(seq 6); do add $RUNNER "$(order "$(uuid)")"; done
  for i in 1 2; do add $RUNNER "select public.count_stock('$(uuid)', '$K', '[{\"item_id\": \"$I\", \"units\": 90}]')"; done
  add $RUNNER "select public.buy_stock('$(uuid)', '$K', '$I', 1, 20, true)"; add $OWNER "select public.buy_stock('$(uuid)', '$K', '$I', 1, 20, false)"
  add $RUNNER "select public.waste_stock('$(uuid)', '$K', '$I', 1, 'x')"; add $RUNNER "select (public.cancel_order('$C', 'x', false)).id"; add $OWNER "select public.close_shift('$S', 0)"; together
  ! grep -l "deadlock" "$W"/out.* || fail "deadlock في المخزون (دورة $r)"
  bad=$(grep -h "ERROR" "$W"/out.* | grep -v "shift_required\|shift_closed" || true); [ -z "$bad" ] || fail "المخزون (دورة $r): $bad"
  eq "$(sys "begin; select string_agg(rule || ' ' || detail, ', ') from tests.check_invariants('$T'); rollback")" "" "بيع وعدّ وشراء وهدر وإلغاء وتقفيل مع بعض: الدفتر مطابق ($r)"
done

eq "$(sys "begin; select string_agg(rule || ' ' || detail, ', ') from tests.check_invariants('$T'); rollback")" "" "الثوابت سليمة بعد كل السباقات"
echo "ALL RACE TESTS PASSED"
