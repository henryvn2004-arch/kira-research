-- ============================================================
-- 096_library_published_year.sql
-- The year filter of the library is now the year of publication (published_at, else created_at; UTC). Before, it was the year in the
-- report's title, and readers took it for the publication year. Coming-soon topics have no year and are not counted there.
-- Replaces library_index_put() of migration 093 (only the three lines that set x.year) and puts the year right in the rows that are
-- there. No rebuild is needed: no other column changes. Only library_index is written, and a draft has no row in it, so this can
-- run while drafts are being uploaded. Idempotent. Access stays as set in 093 (service role only).
-- ============================================================
create or replace function public.library_index_put(p_kind text, p_ref uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare r record; x library_index; lbl jsonb := '{}'; a text := ''; b text := ''; d text := ''; n integer;
begin
  delete from library_index where ref = p_ref and kind = any(case when p_kind in ('report','market') then array['report','market'] else array[p_kind] end);
  x.ref := p_ref; x.names := '{}'; x.weight := 0; x.sector := ''; x.rtype := ''; x.stage := ''; x.year := '';
  if p_kind in ('report','market') then
    select * into r from living_reports where id = p_ref and status = 'published'; if not found then return; end if;
    x.kind := case when r.report_type = 'M' then 'market' else 'report' end;
    x.slug := r.slug; x.code := r.code; x.country := lower(coalesce(r.country, '')); x.industry := lower(coalesce(r.industry, '')); x.sector := library_sector(r.industry_code);
    x.rtype := coalesce(nullif(library_market_type(case when r.report_type = 'M' then r.slug end), ''), r.analysis, ''); x.stage := coalesce(r.stage, '');
    x.year := coalesce(extract(year from coalesce(r.published_at, r.created_at) at time zone 'UTC')::text, ''); x.price := r.price; x.pages := r.pages; x.sort_at := r.published_at;
    select coalesce(jsonb_object_agg(locale, preview->>'industry_label') filter (where preview->>'industry_label' is not null), '{}'), string_agg(title, ' '),
           string_agg(case when r.report_type is distinct from 'M' then preview->>'hook' end, ' '), max(case when jsonb_typeof(preview#>'{data_file,rows}') = 'number' then (preview#>>'{data_file,rows}')::integer end)
      into lbl, b, d, n from report_translations where report_id = p_ref and status = 'published';
    x.companies := n; x.weight := coalesce(n, 0);
    lbl := lbl || jsonb_build_object('en', r.industry);
    select string_agg(v, ' ') into a from (select value v from jsonb_each_text(lbl) union select r.segment where r.report_type is distinct from 'M') s;
    if x.kind = 'market' then d := b; b := ''; end if;      -- a market report's title is product + country + type: nothing new in it
  elsif p_kind = 'interview' then
    select * into r from expert_transcripts where id = p_ref and status = 'published'; if not found then return; end if;
    x.kind := p_kind; x.slug := r.slug; x.country := lower(coalesce(r.market, '')); x.industry := lower(coalesce(r.industry, '')); x.price := r.price; x.sort_at := r.published_at;
    x.year := coalesce(extract(year from r.published_at at time zone 'UTC')::text, '');
    a := r.industry; select string_agg(title, ' '), string_agg(blurb, ' ') into b, d from expert_transcript_translations where transcript_id = p_ref and status = 'published';
  elsif p_kind = 'soon' then
    select t.slug, t.title, t.competency_key, t.priority_score, c.name country, i.name industry, i.sector, k.stage, t.signals->>'hook' hook into r
      from topics t join tax_countries c on c.code = t.country_code join tax_industries i on i.id = t.industry_id left join tax_competencies k on k.key = t.competency_key
      where t.id = p_ref and t.status = 'queued' and t.report_id is null; if not found then return; end if;
    x.kind := p_kind; x.slug := r.slug; x.country := lower(r.country); x.industry := lower(r.industry); x.sector := coalesce(r.sector, ''); x.rtype := coalesce(r.competency_key, '');
    x.stage := coalesce(case r.stage when 'explore' then 'XPL' when 'enter' then 'ENT' when 'expand' then 'XPN' end, ''); x.weight := coalesce(r.priority_score, 0);
    a := r.industry; b := r.title; d := r.hook;
  else return; end if;
  x.price_band := library_price_band(x.price); x.size_band := library_size_band(x.companies);
  -- the product's names in every language are known from its market reports: a topic or a report titled in one language is then found in all of them
  select coalesce(jsonb_object_agg(locale, label), '{}') || lbl, coalesce(a, '') || ' ' || coalesce(string_agg(label, ' '), '') into lbl, a from library_names where subject = x.industry;
  a := library_norm(a); b := library_norm(b); d := library_norm(d);
  select coalesce(array_agg(distinct s) filter (where s <> ''), '{}') into x.names from (select library_same(library_norm(value)) s from jsonb_each_text(lbl) union select library_same(library_norm(r.industry))) q;
  if x.kind = 'report' and r.segment is not null then x.names := x.names || library_same(library_norm(r.segment)); end if;
  x.vec := coalesce((select string_agg(library_lexeme(t, w), ' ') from (
      select library_terms(a) t, '1A' w union all select library_terms(b), '2B' union all select library_terms(d), '4D'
      union all select '=' || replace(x.country, ' ', '_'), '3C' where x.country <> '') q), '')::tsvector;
  insert into library_index select x.*;
  insert into library_words (word, stem) select distinct run, library_stem(run) from library_runs(a || ' ' || b) where not cjk and run !~ '\d' and char_length(run) between 3 and 40 on conflict do nothing;
  if x.kind in ('report','market') and x.industry <> '' then
    insert into library_names (subject, locale, label, norm, brand) select x.industry, key, value, library_norm(value), x.rtype = 'brand_distribution' from jsonb_each_text(lbl) where value <> ''
      on conflict (subject, locale) do update set label = excluded.label, norm = excluded.norm where library_names.label <> excluded.label;
  end if;
end $$;

update public.library_index x set year = y.year
  from (select id, coalesce(extract(year from coalesce(published_at, created_at) at time zone 'UTC')::text, '') as year from public.living_reports where status = 'published') y
  where x.kind in ('report','market') and x.ref = y.id and x.year <> y.year;
update public.library_index set year = '' where kind = 'soon' and year <> '';
comment on column public.library_index.year is 'Year of publication; empty for a coming-soon topic';
