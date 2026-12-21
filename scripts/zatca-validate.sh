#!/usr/bin/env bash
# يفحص فاتورة وإشعار دائن تجربة على قواعد الهيئة الرسمية (نسخة SDK 3.4.9 المنشورة في phive-rules-zatca) وعلى هيكل UBL 2.1.
# محتاج java وxmllint وunzip ونت لـ Maven. ما بيتصلش بالهيئة ومفتاحه بيتولد ويتمسح.
#   ./scripts/zatca-validate.sh [فولدر فيه ملفات xml تانية]
set -euo pipefail
cd "$(dirname "$0")/.."
CACHE="${ZATCA_CACHE:-${TMPDIR:-/tmp}/itruckz-zatca-rules}"; M=https://repo1.maven.org/maven2
OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT
mkdir -p "$CACHE"
get() { [ -s "$CACHE/$2" ] || { curl -fsS "$M/$1/$2" -o "$CACHE/$2.part" && mv "$CACHE/$2.part" "$CACHE/$2"; }; }
get com/helger/phive/rules/phive-rules-zatca/5.1.4 phive-rules-zatca-5.1.4.jar
get com/helger/ubl/ph-ubl21/10.3.0 ph-ubl21-10.3.0.jar
get net/sf/saxon/Saxon-HE/12.5 Saxon-HE-12.5.jar
get org/xmlresolver/xmlresolver/5.2.2 xmlresolver-5.2.2.jar
[ -d "$CACHE/rules" ] || { unzip -qo "$CACHE/phive-rules-zatca-5.1.4.jar" 'external/*' -d "$CACHE/rules"; }

if [ $# -gt 0 ]; then cp "$1"/*.xml "$OUT/"; else node scripts/zatca-samples.mts "$OUT"; fi
# يطبع الملاحظات (بالظبط failed-assert)، وفاضي لو سليم
check() {
  java -Duser.timezone=Asia/Riyadh -cp "$CACHE/Saxon-HE-12.5.jar:$CACHE/xmlresolver-5.2.2.jar" net.sf.saxon.Transform \
    -s:"$1" -xsl:"$CACHE/rules/external/schematron/3.4.9/$2.xsl" -o:"$OUT/report.svrl" 2>/dev/null
  node -e '
    const s = require("fs").readFileSync(process.argv[1], "utf8");
    if (!s.includes("schematron-output") || !s.includes("fired-rule")) { console.log("التقرير ما طلعش"); process.exit(0); }
    for (const m of s.matchAll(/<svrl:failed-assert[^>]*?flag="(\w+)"[\s\S]*?<svrl:text>([\s\S]*?)<\/svrl:text>/g)) console.log(m[1] + ": " + m[2].replace(/\s+/g, " "));
  ' "$OUT/report.svrl"
}
RULES=(CEN-EN16931-UBL 20210819_ZATCA_E-invoice_Validation_Rules)
bad=0
for f in "$OUT"/*.xml; do
  for r in "${RULES[@]}"; do
    found="$(check "$f" "$r")"
    if [ -n "$found" ]; then echo "✗ $(basename "$f") · $r"; echo "$found"; bad=1; else echo "✓ $(basename "$f") · $r"; fi
  done
done

# الفحص نفسه شغال؟ مستند متخرّب لازم يترفض
first="$(ls "$OUT"/*.xml | head -1)"
sed -e 's/<cbc:ID>PIH</<cbc:ID>XXX</' -e 's/<cbc:PayableAmount currencyID="SAR">/&9/' "$first" > "$OUT/broken"
for r in "${RULES[@]}"; do
  [ -n "$(check "$OUT/broken" "$r")" ] && echo "✓ المتخرّب اترفض · $r" || { echo "✗ المتخرّب عدّى · $r"; bad=1; }
done
exit "$bad"
