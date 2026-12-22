-- 2026-12-21 UX wave 2 (S6): report data fixes. NOT applied by the author. Commander applies after owner approval.
-- Order: migration 088 first (adds living_reports.superseded_by), then this file. Every statement is idempotent.
-- Each block starts with a dry-run SELECT (rows that WOULD change); the UPDATE after it changes only those rows.

-- ============================================================
-- 1) Canonical industry labels (living_reports.industry)
--    industry_code is already one code per family (DCT, FIN, TRV, AUT, PHA, BTY, RES, MDV, AGR) and is not touched.
--    Niche names (Palm Oil, Rice, Wine, Cybersecurity, Edtech, Solar, Coffee, ...) stay: they are real sub-industries.
--    Not touched: insights.industry (slug-style tags, separate vocabulary, matched by ilike), eyebrow text in
--    report_translations (stored text such as "VIETNAM · DATA CENTER · MARKET ANALYSIS"; shown as written).
-- ============================================================
drop table if exists _ind_map; create temp table _ind_map(code text, from_label text, to_label text);

insert into _ind_map values
 ('DCT','Data Center','Data centers & cloud'),
 ('DCT','Cloud Infrastructure','Data centers & cloud'),
 ('FIN','Fintech','Fintech & payments'),
 ('FIN','Fintech Payments','Fintech & payments'),
 ('TRV','Tourism','Tourism & hospitality'),
 ('AUT','Automotive','Automotive & mobility'),
 ('PHA','Pharma','Pharmaceuticals'),
 ('BTY','Beauty','Beauty & personal care'),
 ('BTY','Cosmetics','Beauty & personal care'),
 ('BTY','Beauty & Personal Care','Beauty & personal care'),
 ('RES','Real Estate','Real estate'),
 ('RES','Property','Real estate'),
 ('MDV','Medical Devices','Medical devices'),
 ('AGR','Agribusiness','Agriculture & agribusiness');

-- dry run
select r.industry_code, r.industry as now, m.to_label as will_be, count(*) reports
from living_reports r join _ind_map m on m.code = r.industry_code and m.from_label = r.industry
group by 1,2,3 order by 1,2;

update living_reports r set industry = m.to_label
from _ind_map m
where m.code = r.industry_code and m.from_label = r.industry and r.industry <> m.to_label;

-- ============================================================
-- 2) Superseded reports (living_reports.superseded_by = the newer report)
--    HIGH confidence only (same country, same industry code, same topic, older one is a June-era Snapshot, newer one a Deep report).
--    MEDIUM / LOW candidates are listed in the PR description and are NOT applied here.
-- ============================================================
drop table if exists _sup; create temp table _sup(old_slug text, new_slug text);

insert into _sup values
 ('data-center-vietnam-2027',        'vietnam-data-centres-trends-and-outlook-2026'),      -- owner example (525 MW vs 104 MW live)
 ('data-center-malaysia-2026',       'malaysia-data-centres-market-overview-2026'),
 ('data-center-thailand-2026',       'thailand-data-centres-2026'),
 ('data-center-singapore-2027',      'singapore-data-centres-market-overview-2026'),
 ('data-center-indonesia-2026',      'indonesia-data-centres-market-overview-2026'),
 ('thailand-tourism-2026',           'thailand-inbound-tourism-market-overview-2026'),
 ('tourism-japan-2027',              'japan-inbound-tourism-market-overview-2026'),
 ('renewable-energy-philippines-2027','philippines-renewable-power-market-overview-2026'),
 ('halal-beauty-indonesia-2026',     'indonesia-halal-beauty-2026');

-- dry run (both rows must be published, the newer one published later)
select o.slug old_slug, o.published_at::date old_pub, o.pages old_pages, n.slug new_slug, n.published_at::date new_pub, n.pages new_pages,
       (o.superseded_by is not distinct from n.id) already_set
from _sup s join living_reports o on o.slug = s.old_slug join living_reports n on n.slug = s.new_slug
where o.status='published' and n.status='published' and n.published_at > o.published_at;

update living_reports o set superseded_by = n.id
from _sup s, living_reports n
where o.slug = s.old_slug and n.slug = s.new_slug
  and o.status='published' and n.status='published' and n.published_at > o.published_at
  and o.superseded_by is distinct from n.id;

-- ============================================================
-- 3) Preview TOC numbering: numeric labels restart at 01 (coffee-chains started at "03").
--    Letter labels ("ES" = executive summary, used by 128 reports) are kept as written.
-- ============================================================
-- dry run
select r.slug, t.locale, t.toc->0->>'num' first_num, jsonb_array_length(t.toc) rows
from report_translations t join living_reports r on r.id = t.report_id
where jsonb_typeof(t.toc) = 'array' and jsonb_array_length(t.toc) > 0
  and (t.toc->0->>'num') ~ '^[0-9]+$' and (t.toc->0->>'num') not in ('01','1','001')
  and not exists (select 1 from jsonb_array_elements(t.toc) e where coalesce(e->>'num','') !~ '^[0-9]+$')
order by r.slug, t.locale;

update report_translations t set toc = (
  select jsonb_agg(jsonb_set(e.v, '{num}', to_jsonb(lpad(e.ord::text, 2, '0'))) order by e.ord)
  from jsonb_array_elements(t.toc) with ordinality as e(v, ord))
where jsonb_typeof(t.toc) = 'array' and jsonb_array_length(t.toc) > 0
  and (t.toc->0->>'num') ~ '^[0-9]+$' and (t.toc->0->>'num') not in ('01','1','001')
  and not exists (select 1 from jsonb_array_elements(t.toc) e where coalesce(e->>'num','') !~ '^[0-9]+$');
