-- مستخدم الفحص الليلي: يقرا بس، ومن غير لوحات العملاء ولا جوالاتهم ولا الأسماء. مش migration: بيتشغل مرة واحدة على trial.
-- Supabase ← SQL Editor ← الصق الملف كله ← Run. وبعدها سطر لوحدك بباسوورد طويل (ما يتكتبش في أي ملف ولا شات):
--   alter role nightly_reader password '...';
-- شغّله تاني بعد أي migration فيها جدول أو عمود جديد في الفحص.
do $$
declare c record;
begin
  if not exists (select 1 from pg_roles where rolname = 'nightly_reader') then
    create role nightly_reader login bypassrls connection limit 2; -- bypassrls: يشوف كل العربات، والصلاحيات تحت select بس
  end if;
  alter role nightly_reader set statement_timeout = '60s';
  grant usage on schema public to nightly_reader;
  for c in
    select table_name t, string_agg(quote_ident(column_name), ', ') cols from information_schema.columns
    where table_schema = 'public'
      and table_name in ('orders', 'order_items', 'customers', 'shifts', 'cash_movements', 'expenses', 'payments', 'audit_log', 'memberships', 'invoices', 'credit_notes', 'trucks', 'order_item_options', 'options', 'product_prices', 'order_discounts', 'stock_items', 'stock_counts', 'stock_count_lines', 'stock_moves')
      and column_name not in ('plate', 'phone', 'display_name', 'note', 'reason', 'cancel_reason', 'refund_reason', 'data', 'before', 'after', 'old', 'new', 'details')
    group by 1
  loop
    execute format('revoke all on public.%I from nightly_reader', c.t);
    execute format('grant select (%s) on public.%I to nightly_reader', c.cols, c.t);
  end loop;
end $$;
grant execute on function public.profit_report(uuid, date, date, uuid) to nightly_reader;
