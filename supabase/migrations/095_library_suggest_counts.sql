-- ============================================================
-- 095_library_suggest_counts.sql
-- The number beside a suggestion is now the number of results a click on it shows: reports, market reports, interviews and
-- coming-soon topics, counted the way the "All" view filters them. Before, it counted reports and market reports only
-- ("Vietnam, 30 results", then 420 after the click).
-- Replaces library_suggest() of migration 093; only the counts are new. Idempotent, no data change.
-- Access stays as set in 093 (service role only): create or replace keeps it.
-- ============================================================
create or replace function public.library_suggest(q text, loc text default 'en', lim integer default 8) returns jsonb
language plpgsql stable set search_path = public, extensions, pg_temp set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
declare n text := library_norm(left(q, 60)); qp jsonb; rest text; last text; countries text[] := '{}'; out jsonb; c jsonb := '[]'; cjk boolean; pre text[];
begin
  if n = '' then return '[]'; end if;
  qp := library_parse(q); rest := coalesce(qp->>'rest', n); countries := array(select jsonb_array_elements_text(qp->'countries')); cjk := rest ~ '[\u3040-\u9fff\uac00-\ud7af]';
  last := regexp_replace(n, '^.* ', '');
  if (char_length(last) >= case when last ~ '[a-z]' then 3 else 1 end) then pre := array(select distinct key from library_synonyms where scope = 'country' and (term like last || '%' or term = last)); end if;
  if countries = '{}' and cardinality(pre) between 1 and 2 and last <> n then countries := pre; rest := btrim(left(rest, greatest(char_length(rest) - char_length(last), 0))); end if;
  if n = last and cardinality(pre) > 0 or (rest = '' and countries <> '{}') then
    select coalesce(jsonb_agg(jsonb_build_object('t', 'country', 'key', country, 'n', k)), '[]') into c from (select country, count(*) k from library_index where country = any(case when rest = '' then countries || pre else pre end) group by 1 order by 2 desc limit 3) z;
  end if;
  if rest = '' then return c; end if;
  with hit as (
    select subject, brand, min(case when norm = rest then 0 when norm like rest || '%' then 1 when norm like '% ' || rest || '%' then 2 else 3 end) o, min(char_length(norm)) len
      from library_names where norm like case when cjk or char_length(rest) > 3 then '%' else '' end || rest || '%' or norm like '% ' || rest || '%' group by 1, 2 order by o, len limit 40
  ), fuzzy as (
    select subject, brand, 4 o, char_length(norm) len, similarity(norm, rest) sm from library_names where not cjk and char_length(rest) >= 4 and not exists (select 1 from hit) and norm % rest order by sm desc limit 10
  ), a as (select subject, brand, o, len from hit union select subject, brand, o, len from fuzzy),
  o as materialized (select industry, country from library_index where kind in ('interview','soon')),   -- their industry is free text: the filter takes every name that contains the product
  k as (select a.subject, a.brand, min(a.o) o, min(a.len) len, null::text country, (select count(*) from library_index i where i.industry = a.subject and i.kind in ('report','market')) + (select count(*) from o where position(a.subject in o.industry) > 0) n from a group by 1, 2
        union all select a.subject, a.brand, min(a.o), min(a.len), y, (select count(*) from library_index i where i.industry = a.subject and i.country = y and i.kind in ('report','market')) + (select count(*) from o where position(a.subject in o.industry) > 0 and o.country = y) from a, unnest(countries) y where a.o < 3 group by 1, 2, y)
  select coalesce(jsonb_agg(jsonb_build_object('t', case when brand then 'brand' else 'product' end, 'key', subject, 'label', label, 'n', n, 'country', country) order by r), '[]') into out from (
    select k.*, coalesce((select label from library_names x where x.subject = k.subject and x.locale in (loc, 'en') order by x.locale = loc desc limit 1), subject) label, row_number() over (order by k.o, country is null, k.n desc, k.len, k.subject) r from k where n > 0) z where r <= lim;
  return (select coalesce(jsonb_agg(x), '[]') from (select x from jsonb_array_elements(case when n = last and out->0->>'label' is not null and not exists (select 1 from library_synonyms where scope = 'country' and term = n) and c = '[]' then out else c || out end) x limit lim) z);
end $$;
