-- 091: market reports (report_type 'M'): code-only reports sold with an Excel file (kira-pipeline/products).
-- They live in living_reports like every report, so checkout, library and downloads work unchanged; the type keeps them
-- apart from the deep reports in lists, counts, mails and the sitemap. Their price is set at publish ($9-$49 by company
-- count), so the effort-price recompute must leave them alone. Idempotent; additive.
alter table living_reports drop constraint if exists living_reports_report_type_check;
alter table living_reports add constraint living_reports_report_type_check check (report_type is null or report_type in ('D','S','M'));
create index if not exists living_reports_market_idx on living_reports (status, country, market_map_segment) where report_type = 'M';

create or replace function public.recompute_report_prices() returns integer language plpgsql as $function$
declare n integer;
begin
  update living_reports l
     set price = kira_report_price(l.pages, l.exhibits, l.rarity, l.published_at)
   where l.status = 'published'
     and l.pages > 0
     and l.report_type is distinct from 'M'
     and l.price is distinct from kira_report_price(l.pages, l.exhibits, l.rarity, l.published_at);
  get diagnostics n = row_count;
  return n;
end $function$;
