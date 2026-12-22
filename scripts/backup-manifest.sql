-- بصمة البيانات: لكل جدول عدد الصفوف، ومجموع كل عمود رقمي، وبصمة لكل المحتوى (مش بتتأثر بترتيب الصفوف).
-- من غير أي بيانات عملاء. بتتشغل على الأصل وقت النسخة وعلى المسترجعة، والاتنين لازم يطلعوا زي بعض بالحرف
set timezone = 'UTC';
set datestyle = 'ISO, MDY';
select format('%s.%s %s', n.nspname, c.relname, (xpath('/row/c/text()', query_to_xml(format(
    'select concat_ws('' '', ''rows='' || count(*) %s) c from %I.%I x',
    case when n.nspname = 'public' then coalesce(s.sums, '') || ', ''hash='' || coalesce(sum(hashtextextended(x::text, 0)::numeric), 0)' end, n.nspname, c.relname), false, true, '')))[1])
from pg_class c join pg_namespace n on n.oid = c.relnamespace
cross join lateral (select string_agg(format(', ''%s='' || coalesce(sum(x.%I), 0)', a.attname, a.attname), '' order by a.attnum) sums
  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.atttypid = 'numeric'::regtype) s
where c.relkind = 'r' and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname in ('users', 'identities', 'mfa_factors')))
order by n.nspname, c.relname collate "C";
