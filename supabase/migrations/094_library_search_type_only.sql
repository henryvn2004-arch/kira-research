-- ============================================================
-- 094_library_search_type_only.sql
-- A search for a report type only ("distributors thailand", "代理店 タイ") that finds fewer than 4 items now offers close matches:
-- the library's items on that country, or on any country when none is named. Before, it returned nothing at all.
-- Replaces library_search() of migration 093; only the block "only a report type was asked for" is new. Idempotent, no data change.
-- Access stays as set in 093 (service role only): create or replace keeps it.
-- ============================================================
create or replace function public.library_search(p jsonb) returns jsonb
language plpgsql stable set search_path = public, extensions, pg_temp set plan_cache_mode = force_custom_plan as $$
declare
  qp jsonb := library_parse(coalesce(p->>'q', '')); has_q boolean := qp is not null; tsq tsquery; tsa tsquery; same text[] := '{}'; types text[] := '{}'; countries text[] := '{}'; v_code text := qp->>'code';
  kinds text[] := coalesce(array(select jsonb_array_elements_text(p->'kinds')), '{}'); lim int := least(greatest(coalesce((p->>'limit')::int, 24), 1), 96); off int := greatest(coalesce((p->>'offset')::int, 0), 0);
  sec int := (p->>'sections')::int; srt text := coalesce(p->>'sort', case when has_q then 'match' else 'recent' end); loc text := coalesce(p->>'locale', 'en'); only_type boolean := false; page_s int := 29;
  f_country text := coalesce(p->>'country', ''); f_industry text := coalesce(p->>'industry', ''); f_sector text := coalesce(p->>'sector', ''); f_rtype text := coalesce(p->>'rtype', ''); f_stage text := coalesce(p->>'stage', '');
  f_year text := coalesce(p->>'year', ''); f_price text := coalesce(p->>'price', ''); f_size text := coalesce(p->>'size', ''); f_pages text := coalesce(p->>'pages', ''); res jsonb; near jsonb := '[]'; soft tsquery[]; parts text[]; total int;
begin
  if kinds = '{}' then kinds := array['report','market','interview']; end if;
  if has_q and v_code is null then
    select string_agg('(' || x || ')', '&')::tsquery into tsq from jsonb_array_elements_text(qp->'must') x;
    select array_agg(x) into same from jsonb_array_elements_text(qp->'same') x; select coalesce(array_agg(x), '{}') into types from jsonb_array_elements_text(qp->'types') x; select coalesce(array_agg(x), '{}') into countries from jsonb_array_elements_text(qp->'countries') x;
    select string_agg('(' || regexp_replace(regexp_replace(x, '''(:\*)?(?=[|&)]|$)', '''\1:AB', 'g'), ':\*:AB', ':*AB', 'g') || ')', '&')::tsquery into tsa from jsonb_array_elements_text(qp->'must') with ordinality o(x, i) where i > (qp->>'n_country')::int;
    only_type := tsa is null and types <> '{}';      -- "distributors in vietnam": the type is all that was asked for
  end if;
  with m as materialized (
    select kind, ref, country, industry, sector, rtype, stage, year, price_band, size_band, price, sort_at, weight, slug,
      case when kind = any(kinds) then 0 else 1 end + case when f_country = '' or country = f_country then 0 else 2 end + case when f_sector = '' or sector = f_sector then 0 else 4 end
      + case when f_rtype = '' or rtype = f_rtype then 0 else 8 end + case when f_year = '' or year = f_year then 0 else 16 end + case when f_price = '' or price_band = f_price then 0 else 32 end
      + case when f_size = '' or size_band = f_size then 0 else 64 end + case when f_stage = '' or stage = f_stage then 0 else 128 end miss,
      case when not has_q then 0 else case when names && same then 1000 else 0 end + case when tsa is not null and vec @@ tsa then 400 - least(char_length(industry), 90) else 0 end
        + case when rtype = any(types) then 60 else 0 end + case when country = any(countries) then 30 else 0 end + case kind when 'report' then 20 when 'market' then 10 else 0 end end score
    from library_index
    where (tsq is null or vec @@ tsq) and (v_code is null or code like v_code || '%') and (not only_type or rtype = any(types))
      and (f_industry = '' or industry = f_industry or (kind in ('interview','soon') and position(f_industry in industry) > 0))
      and (f_pages = '' or (kind = 'report' and case when f_pages = 'S' then pages <= page_s else pages > page_s end) or (f_pages = 'D' and kind = 'soon'))
  ), ok as materialized (select *, case when sec is not null and not has_q and kind = 'market' then row_number() over (partition by kind, country order by sort_at desc nulls last, weight desc, slug) else 0 end turn from m where miss = 0),   -- turn: the "All" view shows one market report per country before a second one
  ranked as (select *, row_number() over (partition by case when sec is not null then kind end order by
      turn, case when srt = 'match' then score end desc nulls last, case when srt = 'price-asc' then price end asc nulls last, case when srt = 'price-desc' then price end desc nulls last, case when srt = 'oldest' then sort_at end asc nulls last,
      case when kind = 'soon' then 1 else 0 end, date_trunc('day', sort_at) desc nulls last, weight desc, sort_at desc nulls last, slug) rn from ok),
  page as (select * from ranked where case when sec is not null then rn <= sec else rn > off and rn <= off + lim end),
  f as (
    select 'kinds' g, kind k, count(*) n from m where miss & ~1 = 0 group by 2
    union all select 'countries', country, count(*) from m where miss & ~2 = 0 and country <> '' group by 2
    union all select 'sectors', sector, count(*) from m where miss & ~4 = 0 and sector <> '' group by 2
    union all select 'analyses', rtype, count(*) from m where miss & ~8 = 0 and rtype <> '' group by 2
    union all select 'years', year, count(*) from m where miss & ~16 = 0 and year <> '' group by 2
    union all select 'prices', price_band, count(*) from m where miss & ~32 = 0 and price_band <> '' group by 2
    union all select 'sizes', size_band, count(*) from m where miss & ~64 = 0 and size_band <> '' group by 2
    union all select 'stages', stage, count(*) from m where miss & ~128 = 0 and stage <> '' group by 2)
  select jsonb_build_object('total', (select count(*) from ok), 'facets', (select coalesce(jsonb_object_agg(g, o), '{}') from (select g, jsonb_object_agg(k, n) o from f group by g) z),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'ref', ref, 'score', score) order by array_position(array['report','market','interview','soon'], case when sec is not null then kind end), rn), '[]') from page)) into res;
  total := (res->>'total')::int;
  -- nearest: the same words with the country and the filters let go, then items that share at least half of them
  if has_q and v_code is null and off = 0 and total < 4 and jsonb_array_length(qp->'soft') > 0 then
    select array_agg(x) into parts from jsonb_array_elements_text(qp->'parts') x;
    select array_agg(x::tsquery) into soft from jsonb_array_elements_text(qp->'soft') x;
    select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'ref', ref) order by r), '[]') into near from (
      select *, row_number() over (order by (hit >= .5) desc, hit desc, (names && (same || parts)) desc, (country = any(countries)) desc, (kind <> 'soon') desc, char_length(industry), weight desc, slug) r from (
        select li.*, (select sum(case when li.vec @@ s then 1 else 0 end)::numeric / cardinality(soft) from unnest(soft) s) hit from library_index li where li.vec @@ (select string_agg('(' || s::text || ')', '|')::tsquery from unnest(soft) s) or li.names && parts) z
      where (hit >= .5 or names && parts) and not res->'items' @> jsonb_build_array(jsonb_build_object('ref', ref))) y where r <= 8;
  end if;
  -- only a report type was asked for ("distributors in thailand") and there is next to nothing of it: what the library has on that country, or on any when it names none or has nothing there
  if only_type and off = 0 and total < 4 then
    select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'ref', ref) order by r), '[]') into near from (
      select kind, ref, row_number() over (order by (rtype = any(types)) desc, (kind <> 'soon') desc, date_trunc('day', sort_at) desc nulls last, weight desc, slug) r from library_index li
      where (countries = '{}' or country = any(countries) or not exists (select 1 from library_index c where c.country = any(countries))) and not res->'items' @> jsonb_build_array(jsonb_build_object('ref', ref))) y where r <= 8;
  end if;
  return jsonb_build_object('total', total, 'industry_label', (select label from library_names where subject = f_industry and locale in (loc, 'en') order by locale = loc desc limit 1), 'facets', res->'facets', 'items', library_cards(res->'items', loc), 'nearest', library_cards(near, loc), 'fixed', coalesce(qp->'fixed', '{}'));
end $$;
