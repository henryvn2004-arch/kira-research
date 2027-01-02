-- ============================================================
-- 093_library_search.sql
-- Library search, filters and suggestions for 30,000+ reports in five languages.
-- Apply BEFORE the site code that calls library_search() / library_suggest() goes live. Additive and idempotent.
--
--   library_index     one light row per PUBLISHED report, market report and interview, and per queued ("coming soon") topic.
--                     Drafts and retired rows are never in it. Every language of an item is in the same row.
--   library_names     product and brand names in each language (suggestions, "exact product" ranking)
--   library_words     every Latin word in the index (typo correction)
--   library_synonyms  country, report-type and filler words readers type, and words that mean the same (tyre / tire)
--   library_search()  one call = the page of items + the total + every sidebar count + nearest results
--   library_suggest() the suggestion box
--
-- Kept up to date by triggers on living_reports, report_translations, expert_transcripts(+translations) and topics.
-- An error while indexing never stops a publish; the hourly job library-index-repair puts missed items right (library_index_todo lists what still fails).
-- select library_index_rebuild();  builds everything again (also the last line of this file).
-- Access: service role only. RLS is on without a policy, and nothing is executable by anon / authenticated.
-- How words are matched: Latin words by stem, Chinese/Japanese/Korean text by pairs of characters, so it needs no word breaks.
-- ============================================================
create extension if not exists fuzzystrmatch with schema extensions;   -- levenshtein()

create table if not exists public.library_index (
  kind       text not null check (kind in ('report','market','interview','soon')),
  ref        uuid not null,
  slug       text not null,
  code       text,
  country    text not null default '',   -- lower-case English name, '' = none; the same for the filter columns below
  industry   text not null default '',   -- lower-case product, industry or brand name
  sector     text not null default '',
  rtype      text not null default '',   -- report type: one of the five market types, else the analysis key
  stage      text not null default '',
  year       text not null default '',
  price      integer,
  price_band text not null default '',
  companies  integer,
  size_band  text not null default '',
  pages      integer,
  sort_at    timestamptz,
  weight     real not null default 0,    -- order inside one day: companies listed, or topic priority
  names      text[] not null default '{}',
  vec        tsvector not null,
  primary key (kind, ref)
);
create index if not exists library_index_vec_idx      on public.library_index using gin (vec);
create index if not exists library_index_industry_idx on public.library_index (industry, country);
create index if not exists library_index_names_idx    on public.library_index using gin (names);

create table if not exists public.library_names (
  subject text not null,                 -- = library_index.industry
  locale  text not null,
  label   text not null,
  norm    text not null,
  brand   boolean not null default false,
  primary key (subject, locale)
);
create index if not exists library_names_norm_idx on public.library_names (norm text_pattern_ops);
create index if not exists library_names_trgm_idx on public.library_names using gin (norm public.gin_trgm_ops);

create table if not exists public.library_words (word text primary key, stem text);
create index if not exists library_words_stem_idx   on public.library_words (stem);
create index if not exists library_words_prefix_idx on public.library_words (word text_pattern_ops);
create index if not exists library_words_trgm_idx   on public.library_words using gin (word public.gin_trgm_ops);

create table if not exists public.library_synonyms (
  scope text not null check (scope in ('country','type','filler','word')),   -- word: key and term mean the same
  key   text not null,
  term  text not null,                   -- as written by library_norm()
  primary key (term, scope, key)
);

create table if not exists public.library_index_todo (kind text not null, ref uuid not null, error text, at timestamptz not null default now(), primary key (kind, ref));   -- items the trigger could not index

do $$ declare t text; begin
  foreach t in array array['library_index','library_names','library_words','library_synonyms','library_index_todo'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- ── Text helpers ────────────────────────────────────────────
-- lower case, no accents, full-width to half-width, punctuation to spaces; the Japanese middle dot disappears.
create or replace function public.library_norm(t text) returns text
language sql immutable parallel safe set search_path = public, extensions, pg_temp as $$
  select btrim(regexp_replace(translate(lower(unaccent('unaccent', lower(normalize(coalesce(t, ''), nfkc)))), '・·''’', ''),
         '[\s!-/:-@\[-`{-~、。「」『』【】〈〉《》–—―…“”‘„•→×]+', ' ', 'g'))
$$;
-- English stem of one word ('beers' -> 'beer'); words without one stay as they are.
create or replace function public.library_stem(w text) returns text
language sql immutable parallel safe set search_path = public, extensions, pg_temp as $$
  select coalesce((ts_lexize('english_stem', w))[1], w)
$$;
-- A text split into runs: Latin words, and stretches of Chinese/Japanese/Korean characters.
create or replace function public.library_runs(norm text) returns table (run text, cjk boolean)
language sql immutable parallel safe set search_path = public, extensions, pg_temp as $$
  select m[1], m[1] ~ '^[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]' from regexp_matches(norm, '([\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+|[^\s\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+)', 'g') m
$$;
-- Pairs of characters of one CJK run.
create or replace function public.library_pairs(run text) returns text[]
language sql immutable parallel safe set search_path = public, extensions, pg_temp as $$
  select case when char_length(run) < 2 then array[run] else array(select distinct substr(run, i, 2) from generate_series(1, char_length(run) - 1) i) end
$$;
-- Every term stored for a text.
create or replace function public.library_terms(norm text) returns setof text
language sql immutable parallel safe set search_path = public, extensions, pg_temp as $$
  with r as (select * from library_runs(norm))
  select run from r where not cjk
  union select library_stem(run) from r where not cjk
  union select x from r, unnest(library_pairs(run)) x where cjk
  union select substr(run, i, 1) from r, generate_series(1, char_length(run)) i where cjk   -- one-character names (tea, rice)
$$;
-- A name in the form used for "is this exactly the product": stems, no spaces between CJK runs and words.
create or replace function public.library_same(norm text) returns text
language sql immutable parallel safe set search_path = public, extensions, pg_temp as $$
  select coalesce(string_agg(case when cjk then run else library_stem(run) end, ' ' order by ordinality), '')
  from library_runs(norm) with ordinality where run not in ('and', 'the', 'of', 'for')
$$;
create or replace function public.library_lexeme(term text, w text) returns text
language sql immutable parallel safe as $$ select '''' || replace(replace(term, '\', '\\'), '''', '''''') || ''':' || w $$;

-- The 12 sector groups of the site (api/_lib/sectors.js; tests/library-search.test.mjs compares both).
create or replace function public.library_sector(code text) returns text language sql immutable parallel safe as $$
  select case upper(coalesce(code, ''))
    when 'FNB' then 'food' when 'AGR' then 'food' when 'FSV' then 'food'
    when 'RTL' then 'consumer' when 'CPG' then 'consumer' when 'ECM' then 'consumer' when 'BTY' then 'consumer'
    when 'FIN' then 'finance' when 'BNK' then 'finance' when 'INS' then 'finance' when 'WLT' then 'finance' when 'CAP' then 'finance'
    when 'SFT' then 'tech' when 'DCT' then 'tech' when 'SEM' then 'tech' when 'MED' then 'tech'
    when 'HLT' then 'health' when 'MDV' then 'health' when 'PHA' then 'health' when 'CAR' then 'health'
    when 'RES' then 'property' when 'CON' then 'property' when 'AUT' then 'auto'
    when 'LOG' then 'logistics' when 'AVI' then 'logistics'
    when 'ENR' then 'energy' when 'MIN' then 'energy' when 'CHM' then 'energy'
    when 'MFG' then 'industrial' when 'TRV' then 'travel' when 'EDU' then 'services' when 'PRO' then 'services' else '' end
$$;
-- Report type of a market report, from its address; '' for anything else.
create or replace function public.library_market_type(slug text) returns text language sql immutable parallel safe as $$
  select case when slug ~ '-market-structure-\d{4}$' then 'market_structure' when slug ~ '-distributor-selection-kit-\d{4}$' then 'distributor_selection'
              when slug ~ '-route-to-market-\d{4}$' then 'route_to_market' when slug ~ '-country-of-origin-\d{4}$' then 'country_of_origin'
              when slug ~ '-brand-distribution-\d{4}$' then 'brand_distribution' else '' end
$$;
create or replace function public.library_price_band(p integer) returns text language sql immutable parallel safe as $$
  select case when p is null then '' when p < 20 then 'u20' when p < 40 then '20-39' when p < 60 then '40-59' else '60' end $$;
create or replace function public.library_size_band(n integer) returns text language sql immutable parallel safe as $$
  select case when n is null then '' when n < 50 then 'u50' when n < 100 then '50-99' when n < 500 then '100-499' else '500' end $$;

-- ── Words readers type ──────────────────────────────────────
delete from public.library_synonyms;
insert into public.library_synonyms (scope, key, term)
select distinct 'country', k, public.library_norm(t) from (values
  ('vietnam', array['vietnam','viet nam','vn','vietnamese','việt nam','ベトナム','베트남','越南']),
  ('thailand', array['thailand','th','thai','タイ','タイ王国','태국','泰国','泰國']),
  ('indonesia', array['indonesia','indonesian','インドネシア','인도네시아','印度尼西亚','印度尼西亞','印尼']),
  ('malaysia', array['malaysia','my','malaysian','マレーシア','말레이시아','马来西亚','馬來西亞','大马']),
  ('singapore', array['singapore','sg','singaporean','シンガポール','싱가포르','싱가폴','新加坡']),
  ('philippines', array['philippines','philippine','ph','filipino','フィリピン','필리핀','菲律宾','菲律賓']),
  ('cambodia', array['cambodia','kh','cambodian','カンボジア','캄보디아','柬埔寨']),
  ('laos', array['laos','lao','ラオス','라오스','老挝','老撾','寮國']),
  ('myanmar', array['myanmar','mm','burma','ミャンマー','미얀마','缅甸','緬甸']),
  ('brunei', array['brunei','bn','ブルネイ','브루나이','文莱','文萊','汶萊']),
  ('australia', array['australia','au','australian','オーストラリア','豪州','호주','오스트레일리아','澳大利亚','澳大利亞','澳洲']),
  ('new zealand', array['new zealand','nz','ニュージーランド','뉴질랜드','新西兰','新西蘭','紐西蘭']),
  ('taiwan', array['taiwan','tw','taiwanese','台湾','臺灣','台灣','대만','타이완','中国台湾','中國台灣']),
  ('japan', array['japan','jp','japanese','日本','일본']),
  ('south korea', array['south korea','korea','kr','korean','韓国','대한민국','한국','韩国','韓國','南韓']),
  ('hong kong', array['hong kong','hk','hongkong','香港','홍콩'])
) v(k, ts), unnest(ts) t;
insert into public.library_synonyms (scope, key, term)
select distinct 'type', k, public.library_norm(t) from (values
  ('market_structure', array['market structure','structure','value chain','supply chain','市場構造','バリューチェーン','サプライチェーン','시장 구조','시장구조','공급망','市场结构','市場結構','供应链','供應鏈']),
  ('value_chain', array['value chain','supply chain','バリューチェーン','가치사슬','价值链','價值鏈']),
  ('distributor_selection', array['distributor selection kit','distributor selection','distributors','distributor','dealers','dealer','importers','importer','wholesalers','wholesaler','agents','agent','partners','partner','代理店選定キット','代理店','販売代理店','輸入業者','卸売業者','パートナー','유통사 선정 키트','유통사','수입사','대리점','도매상','파트너','经销商遴选工具包','经销商','經銷商遴選工具組','經銷商','代理商','进口商','進口商','批发商','批發商']),
  ('partner_search', array['partners','partner','distributors','distributor','パートナー','파트너','合作伙伴','合作夥伴']),
  ('route_to_market', array['route to market','distribution channels','distribution channel','sales channels','channels','channel','distribution','流通ルート','流通チャネル','流通','販路','販売経路','유통 채널','유통채널','유통 경로','유통','渠道模式','渠道','分销渠道','通路模式','通路','銷售通路']),
  ('distribution_channel', array['distribution channels','distribution channel','channels','channel','distribution','流通チャネル','流通','販路','유통 채널','유통','分销渠道','渠道','通路']),
  ('country_of_origin', array['country of origin','origin','imports from','原産国','원산지','原产地','原產地','原产国','原產國']),
  ('brand_distribution', array['brand distribution map','brand distribution','who sells','ブランド流通マップ','ブランド流通','브랜드 유통 지도','브랜드 유통','品牌分销版图','品牌分销','品牌經銷版圖','品牌經銷']),
  ('market_assessment', array['market overview','overview','market size','市場概要','市場規模','시장 개요','시장 규모','시장규모','市场概览','市场规模','市場概況','市場規模']),
  ('competitive_intelligence', array['competitive landscape','competition','competitors','leading companies','競争環境','競合','경쟁 구도','경쟁사','竞争格局','競爭格局','竞争']),
  ('regulatory_climate', array['regulatory landscape','regulation','regulations','規制環境','規制','규제 환경','규제','监管环境','監管環境','法规','法規']),
  ('market_entry', array['market entry strategy','market entry','entry strategy','市場参入戦略','市場参入','시장 진출 전략','시장 진출','市场进入策略','市场进入','市場進入']),
  ('trends_outlook', array['trends and outlook','trends','trend','outlook','forecast','トレンドと展望','トレンド','展望','트렌드와 전망','트렌드','전망','趋势与展望','趋势','趨勢','前景'])
) v(k, ts), unnest(ts) t;
insert into public.library_synonyms (scope, key, term)
select distinct 'filler', '', public.library_norm(t) from unnest(array['market','markets','marketplace report','report','reports','market report','market research','industry','industries','sector','research','study','analysis','companies','company','in','of','the','and','or','for','a','an','to','with','on','by','at','from','who is in the','how','what','about',
  '市場レポート','市場調査','市場','レポート','業界','産業','企業','における','について','会社','시장 보고서','시장 조사','시장','보고서','산업','업계','기업','회사','市场报告','市场','报告','行业','产业','企业','公司','市場報告','報告','行業','產業','企業','研究']) t
on conflict do nothing;
insert into public.library_synonyms (scope, key, term)
select 'word', a, b from (values ('centre','center'),('tyre','tire'),('tyres','tires'),('fibre','fiber'),('aluminium','aluminum'),('jewellery','jewelry'),('colour','color'),('mould','mold'),('moulds','molds'),('grey','gray'),
  ('auto','automotive'),('auto','car'),('medicine','drug'),('medicines','drugs'),('medicines','pharmaceuticals'),('pharma','pharmaceuticals'),('mobile','cellphone'),('fridge','refrigerator'),('fridges','refrigerators'),('sofa','couch'),('nappies','diapers'),
  ('ev','electric vehicle'),('tv','televisions'),('ups','uninterruptible'),('glasses','eyewear'),('spectacles','eyewear'),('yoghurt','yogurt'),('doughnut','donut'),('doughnuts','donuts'),('flavour','flavor'),('flavours','flavors'),('flavours','flavourings'),('vapour','vapor'),
  ('knife','knives'),('shelf','shelves'),('leaf','leaves'),('scarf','scarves'),('汽车零部件','汽配'),('汽车零部件','汽车配件'),('胶粘','不干胶'),('汽車零組件','汽配')) v(x, y),
  lateral (values (x, y), (y, x)) z(a, b) on conflict do nothing;

-- ── Writing the index ───────────────────────────────────────
-- Puts one item in, or takes it out when it is no longer public. Everything else here calls this.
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
    x.year := coalesce(r.year::text, ''); x.price := r.price; x.pages := r.pages; x.sort_at := r.published_at;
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
    x.year := coalesce(extract(year from r.published_at)::text, '');
    a := r.industry; select string_agg(title, ' '), string_agg(blurb, ' ') into b, d from expert_transcript_translations where transcript_id = p_ref and status = 'published';
  elsif p_kind = 'soon' then
    select t.slug, t.title, t.year, t.competency_key, t.priority_score, c.name country, i.name industry, i.sector, k.stage, t.signals->>'hook' hook into r
      from topics t join tax_countries c on c.code = t.country_code join tax_industries i on i.id = t.industry_id left join tax_competencies k on k.key = t.competency_key
      where t.id = p_ref and t.status = 'queued' and t.report_id is null; if not found then return; end if;
    x.kind := p_kind; x.slug := r.slug; x.country := lower(r.country); x.industry := lower(r.industry); x.sector := coalesce(r.sector, ''); x.rtype := coalesce(r.competency_key, '');
    x.stage := coalesce(case r.stage when 'explore' then 'XPL' when 'enter' then 'ENT' when 'expand' then 'XPN' end, ''); x.year := coalesce(r.year::text, ''); x.weight := coalesce(r.priority_score, 0);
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

create or replace function public.library_index_rebuild() returns integer
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  delete from library_index; delete from library_names; delete from library_words; delete from library_index_todo;
  insert into library_words (word, stem) select distinct w, library_stem(w) from library_synonyms, regexp_split_to_table(term, ' ') w where scope <> 'filler' and w ~ '^[a-z]{4,}$' on conflict do nothing;
  perform library_index_put('report', id) from (select id from living_reports where status = 'published' order by report_type = 'M' desc nulls last) z;   -- market reports first: they bring the product names
  perform library_index_put('interview', id) from expert_transcripts where status = 'published';
  perform library_index_put('soon', id) from topics where status = 'queued' and report_id is null;
  return (select count(*) from library_index);
end $$;

-- Triggers. A draft costs one comparison and writes nothing. An error in here never stops the write that fired it (a publish, an edit):
-- the item is noted in library_index_todo and library_index_repair() puts it right.
create or replace function public.library_index_trigger() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare o jsonb; n jsonb; k text; rid uuid; e text;
begin
  begin
    if tg_op <> 'INSERT' then o := to_jsonb(old) - 'preview' - 'full_content' - 'signals'; end if;
    if tg_op <> 'DELETE' then n := to_jsonb(new) - 'preview' - 'full_content' - 'signals'; end if;
    if tg_table_name in ('living_reports', 'expert_transcripts') then
      if 'published' in (coalesce(o->>'status', ''), coalesce(n->>'status', '')) then k := case tg_table_name when 'living_reports' then 'report' else 'interview' end; rid := coalesce(n->>'id', o->>'id')::uuid; end if;
    elsif tg_table_name = 'report_translations' then
      select 'report', l.id into k, rid from living_reports l where l.id = coalesce(n->>'report_id', o->>'report_id')::uuid and l.status = 'published';
    elsif tg_table_name = 'expert_transcript_translations' then
      select 'interview', t.id into k, rid from expert_transcripts t where t.id = coalesce(n->>'transcript_id', o->>'transcript_id')::uuid and t.status = 'published';
    elsif tg_table_name = 'topics' then
      if 'queued' in (coalesce(o->>'status', ''), coalesce(n->>'status', '')) then k := 'soon'; rid := coalesce(n->>'id', o->>'id')::uuid; end if;
    end if;
    if rid is not null then perform library_index_put(k, rid); end if;
  exception when others then
    e := sqlerrm; raise warning 'library index: % % not updated: %', k, rid, e;
    begin
      if rid is not null then insert into library_index_todo (kind, ref, error) values (k, rid, e) on conflict (kind, ref) do update set error = excluded.error, at = now(); end if;
    exception when others then raise warning 'library index: % % not noted for repair: %', k, rid, sqlerrm; end;
  end;
  return null;
end $$;

-- Puts right only what is wrong: items noted by the trigger, public items missing from the index, and rows whose item is no longer public. Runs every hour (below).
-- An item that fails again stays noted, with its error, and does not stop the others.
create or replace function public.library_index_repair() returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare w record; good integer := 0; bad integer := 0; e text;
begin
  for w in
    with want as (select 'report' k, id from living_reports where status = 'published' union all select 'interview', id from expert_transcripts where status = 'published'
                  union all select 'soon', t.id from topics t join tax_countries c on c.code = t.country_code join tax_industries i on i.id = t.industry_id where t.status = 'queued' and t.report_id is null),
         have as (select case kind when 'market' then 'report' else kind end k, ref id from library_index)
    select kind k, ref id from library_index_todo union (select * from want except select * from have) union (select * from have except select * from want)
  loop
    begin
      perform library_index_put(w.k, w.id); delete from library_index_todo where kind = w.k and ref = w.id; good := good + 1;
    exception when others then
      e := sqlerrm; bad := bad + 1; raise warning 'library index: % % still fails: %', w.k, w.id, e;
      insert into library_index_todo (kind, ref, error) values (w.k, w.id, e) on conflict (kind, ref) do update set error = excluded.error, at = now();
    end;
  end loop;
  return jsonb_build_object('repaired', good, 'failed', bad);
end $$;
drop trigger if exists library_index_sync on public.living_reports;
create trigger library_index_sync after insert or delete or update of status, slug, code, country, industry, industry_code, segment, analysis, stage, year, price, pages, published_at, report_type on public.living_reports for each row execute function public.library_index_trigger();
drop trigger if exists library_index_sync on public.report_translations;
create trigger library_index_sync after insert or delete or update of status, title, preview on public.report_translations for each row execute function public.library_index_trigger();
drop trigger if exists library_index_sync on public.expert_transcripts;
create trigger library_index_sync after insert or delete or update of status, slug, market, industry, price, published_at on public.expert_transcripts for each row execute function public.library_index_trigger();
drop trigger if exists library_index_sync on public.expert_transcript_translations;
create trigger library_index_sync after insert or delete or update of status, title, blurb on public.expert_transcript_translations for each row execute function public.library_index_trigger();
drop trigger if exists library_index_sync on public.topics;
create trigger library_index_sync after insert or delete or update of status, slug, title, year, country_code, industry_id, competency_key, priority_score, report_id, signals on public.topics for each row execute function public.library_index_trigger();

-- One Latin word as a query: the word, its stem and the words that mean the same.
create or replace function public.library_word_query(w text) returns text
language sql stable set search_path = public, extensions, pg_temp as $$
  select string_agg(distinct q, '|') from (select quote_literal(w) q union select quote_literal(library_stem(w)) where length(library_stem(w)) > 2 and w <> 'glasses'   -- 'ups' is not 'up', glasses are not glass
    union select '(' || (select string_agg(quote_literal(library_stem(x)), '&') from regexp_split_to_table(key, ' ') x) || ')' from library_synonyms where scope = 'word' and term = w) z
$$;

-- ── Reading a query ─────────────────────────────────────────
-- Returns { must: [tsquery text, ...] one per thing asked for, soft: [...] the same for nearest results, countries, types, same: exact-name forms, code, fixed: {typed: used} }
create or replace function public.library_parse(q text) returns jsonb
language plpgsql stable set search_path = public, extensions, pg_temp as $$
declare n text := library_norm(left(q, 120)); rest text; s record; w record; must text[] := '{}'; soft text[] := '{}'; countries text[] := '{}'; types text[] := '{}';
  same text[] := '{}'; fixed jsonb := '{}'; alt text; p text; kept text[] := '{}'; whole boolean; c text; cw text[] := '{}'; parts text[] := '{}';
begin
  if upper(btrim(q)) ~ '^[A-Z]{2}-[A-Z0-9-]{1,20}$' then return jsonb_build_object('code', upper(btrim(q)), 'must', '[]'::jsonb); end if;
  if n = '' then return null; end if;
  rest := ' ' || n || ' ';
  -- countries. A country word also counts when the product itself carries it ("japanese restaurants"), so both are allowed.
  for s in select key, term, term ~ '[\u3040-\u9fff\uac00-\ud7af]' cjk from library_synonyms where scope = 'country' and position(term in n) > 0 order by char_length(term) desc, key loop
    p := case when s.cjk then '(における|での|向け|の|에서|의|的)?' || s.term || '(における|での|向け|の|에서|의|的)?' else ' ' || s.term || ' ' end;
    continue when rest !~ p;
    rest := regexp_replace(rest, p, ' ', 'g'); countries := countries || s.key; cw := cw || (s.key || '|' || s.term);
  end loop;
  -- typo in a country name ("vietnm")
  for w in select run from library_runs(rest) where not cjk and char_length(run) >= 5 loop
    continue when exists (select 1 from library_words where word = w.run or stem = library_stem(w.run)) or exists (select 1 from library_synonyms where term = w.run);
    select y.key, y.term into s from library_synonyms y where scope = 'country' and y.term ~ '^[a-z]{5,}$' and levenshtein_less_equal(left(w.run, 60), y.term, 2) <= case when char_length(w.run) > 6 then 2 else 1 end
      order by levenshtein(left(w.run, 60), y.term) limit 1;
    if found then rest := replace(rest, ' ' || w.run || ' ', ' '); countries := countries || s.key; cw := cw || (s.key || '|' || s.term); fixed := fixed || jsonb_build_object(w.run, s.term); end if;
  end loop;
  rest := ' ' || btrim(regexp_replace(rest, '\s+', ' ', 'g')) || ' ';
  -- a product whose own name holds such words ("distribution boxes") keeps them
  whole := exists (select 1 from library_index where names @> array[library_same(btrim(rest))]) and btrim(rest) <> '';
  for s in select scope, key, term, term ~ '[\u3040-\u9fff\uac00-\ud7af]' cjk from library_synonyms where scope in ('type','filler') and position(term in rest) > 0 order by char_length(term) desc, scope desc loop
    p := case when s.cjk then '(における|の|의|的)?' || s.term || '(における|の|을|를|의|的)?' else ' ' || s.term || ' ' end;
    if s.scope = 'type' and (rest ~ p or s.term = any(kept)) then types := types || s.key; kept := kept || s.term; end if;
    continue when whole;
    alt := regexp_replace(rest, p, '  ', 'g');
    -- a filler inside an unbroken CJK name stays when nothing would be left of the product
    rest := case when s.scope = 'filler' and btrim(alt) = '' and types = '{}' and countries = '{}' then rest else alt end;
  end loop;
  rest := btrim(regexp_replace(rest, '\s+', ' ', 'g'));
  -- countries as conditions
  foreach c in array cw loop
    select coalesce('(' || string_agg(quote_literal(library_stem(run)), '&') || ')', '') into alt from library_runs(split_part(c, '|', 2)) where not cjk and run ~ '(ese|ean|ian|thai)$';
    must := must || (quote_literal('=' || replace(split_part(c, '|', 1), ' ', '_')) || case when alt <> '' and rest <> '' then '|' || alt else '' end);
  end loop;
  -- the words of the product
  kept := '{}';
  for w in select run, cjk from library_runs(rest) loop
    if w.cjk then
      must := must || (select string_agg('(' || (select string_agg(quote_literal(x), '&') from unnest(library_pairs(v)) x) || ')', '|') from
        (select w.run v union select replace(w.run, term, key) from library_synonyms where scope = 'word' and w.run like '%' || term || '%') z); soft := soft || (select array_agg(quote_literal(x)) from unnest(library_pairs(w.run)) x); kept := kept || w.run;
      continue;
    end if;
    alt := library_stem(w.run); p := null;
    -- two words written as one ("datacenter")
    if char_length(w.run) between 7 and 30 and not exists (select 1 from library_words where word = w.run or stem = alt) then
      select i into s from generate_series(3, char_length(w.run) - 3) i where exists (select 1 from library_words where word = left(w.run, i)) and exists (select 1 from library_words where word = substr(w.run, i + 1)) order by abs(i - char_length(w.run) / 2.0) limit 1;
      if found then
        foreach c in array array[left(w.run, s.i), substr(w.run, s.i + 1)] loop p := library_word_query(c); must := must || p; soft := soft || p; kept := kept || c; end loop;
        continue;
      end if;
    end if;
    if w.run ~ '\d' or exists (select 1 from library_words where word = w.run or stem = alt) or exists (select 1 from library_synonyms where scope = 'word' and term = w.run) then p := library_word_query(w.run); kept := kept || w.run;
    elsif char_length(w.run) >= 3 and exists (select 1 from library_words where word like w.run || '%') then p := quote_literal(w.run) || ':*'; kept := kept || w.run;
    elsif char_length(w.run) >= 4 then
      select word into c from (select word, levenshtein(word, left(w.run, 60)) lv, similarity(word, w.run) sm from library_words where word % w.run or (left(word, 1) = left(w.run, 1) and char_length(word) between char_length(w.run) - 1 and char_length(w.run) + 1)) z
        where lv <= case when char_length(w.run) >= 7 then 2 when char_length(w.run) >= 5 and sm >= .3 then 2 else 1 end order by lv, sm desc, word limit 1;
      if found then p := library_word_query(c); kept := kept || c; fixed := fixed || jsonb_build_object(w.run, c); end if;
    end if;
    if p is null then must := must || quote_literal(w.run); else must := must || p; soft := soft || p; end if;
  end loop;
  -- CJK: every part of what was typed, to offer the product whose whole name is in it
  parts := array(select distinct substr(k, i, n_) from unnest(kept) k, generate_series(1, least(char_length(k), 16)) i, generate_series(2, 8) n_ where k ~ '^[\u3040-\u9fff\uac00-\ud7af]' and i + n_ - 1 <= char_length(k));
  same := array(select distinct x from unnest(array[library_same(n), library_same(array_to_string(kept, ' '))] || array(select library_same(key) from library_synonyms where scope = 'word' and term = array_to_string(kept, ' '))) x where x <> '');
  return jsonb_build_object('must', to_jsonb(must), 'soft', to_jsonb(soft), 'countries', to_jsonb(countries), 'types', to_jsonb(types), 'same', to_jsonb(same), 'parts', to_jsonb(parts), 'fixed', fixed, 'rest', rest, 'n_country', cardinality(cw));
end $$;

-- ── The list ────────────────────────────────────────────────
-- p: { q, kinds: [report,market,interview,soon], country, industry, sector, rtype, stage, year, price, size, pages: S|D, locale, sort, limit, offset, sections: n }
-- sections = n gives the best n of EACH kind instead of one page. Filters are lower-case values as stored.
-- Returns { total, facets, items, nearest, fixed, industry_label }; every facet group is counted with all the OTHER filters on.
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
  return jsonb_build_object('total', total, 'industry_label', (select label from library_names where subject = f_industry and locale in (loc, 'en') order by locale = loc desc limit 1), 'facets', res->'facets', 'items', library_cards(res->'items', loc), 'nearest', library_cards(near, loc), 'fixed', coalesce(qp->'fixed', '{}'));
end $$;

-- The fields a list row shows, in the order given. Reads the live rows again, so a row that stopped being public can never be shown.
create or replace function public.library_cards(list jsonb, loc text) returns jsonb
language sql stable set search_path = public, extensions, pg_temp as $$
  with l as (select x->>'kind' kind, (x->>'ref')::uuid ref, x->'score' score, i from jsonb_array_elements(list) with ordinality a(x, i))
  select coalesce(jsonb_agg(c || jsonb_build_object('score', l.score) order by i), '[]') from l join (
    select l.i, jsonb_build_object('kind', l.kind, 'code', r.code, 'slug', r.slug, 'country', r.country, 'industry', r.industry, 'industry_code', r.industry_code, 'year', r.year, 'pages', r.pages, 'price', r.price, 'stage', r.stage, 'analysis', r.analysis,
        'rtype', coalesce(nullif(library_market_type(case when r.report_type = 'M' then r.slug end), ''), r.analysis), 'report_type', r.report_type, 'published_at', r.published_at, 'cover_url', r.cover_url, 'cover_thumb_url', r.cover_thumb_url,
        'superseded_by', s.slug, 'locale', t.locale, 'title', t.title, 'hook', t.preview->>'hook', 'lede', t.preview->'lede', 'industry_label', t.preview->>'industry_label', 'companies', t.preview#>'{data_file,rows}') c
      from l join living_reports r on r.id = l.ref and r.status = 'published' left join living_reports s on s.id = r.superseded_by and s.status = 'published'
      left join lateral (select * from report_translations t where t.report_id = r.id and t.status = 'published' and t.locale in (loc, case when loc = 'tw' then 'zh' end, 'en') order by t.locale = loc desc, t.locale = 'en' limit 1) t on true
      where l.kind in ('report','market')
    union all
    select l.i, jsonb_build_object('kind', l.kind, 'slug', e.slug, 'country', e.market, 'industry', e.industry, 'price', e.price, 'published_at', e.published_at, 'thumb', e.thumb_url, 'locale', t.locale, 'title', t.title, 'blurb', t.blurb)
      from l join expert_transcripts e on e.id = l.ref and e.status = 'published'
      join lateral (select * from expert_transcript_translations t where t.transcript_id = e.id and t.status = 'published' and t.locale in (loc, case when loc = 'tw' then 'zh' end, 'en') order by t.locale = loc desc, t.locale = 'en' limit 1) t on true
      where l.kind = 'interview'
    union all
    select l.i, jsonb_build_object('kind', l.kind, 'slug', t.slug, 'title', t.title, 'year', t.year, 'signals', jsonb_build_object('hook', t.signals->'hook', 'planned', t.signals->'planned'), 'analysis', t.competency_key, 'rtype', t.competency_key,
        'country', c.name, 'industry', i.name, 'sector', i.sector, 'stage', case k.stage when 'explore' then 'XPL' when 'enter' then 'ENT' when 'expand' then 'XPN' end)
      from l join topics t on t.id = l.ref and t.status = 'queued' and t.report_id is null join tax_countries c on c.code = t.country_code join tax_industries i on i.id = t.industry_id left join tax_competencies k on k.key = t.competency_key
      where l.kind = 'soon') z using (i)
$$;

-- ── Suggestions while typing ────────────────────────────────
-- [{ t: product|brand|country, key, label, n, country }]: products and brands by name in any language, with the number of published reports. "coffee viet" also offers the product in that country.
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
    select coalesce(jsonb_agg(jsonb_build_object('t', 'country', 'key', country, 'n', k)), '[]') into c from (select country, count(*) k from library_index where kind in ('report','market') and country = any(case when rest = '' then countries || pre else pre end) group by 1 order by 2 desc limit 3) z;
  end if;
  if rest = '' then return c; end if;
  with hit as (
    select subject, brand, min(case when norm = rest then 0 when norm like rest || '%' then 1 when norm like '% ' || rest || '%' then 2 else 3 end) o, min(char_length(norm)) len
      from library_names where norm like case when cjk or char_length(rest) > 3 then '%' else '' end || rest || '%' or norm like '% ' || rest || '%' group by 1, 2 order by o, len limit 40
  ), fuzzy as (
    select subject, brand, 4 o, char_length(norm) len, similarity(norm, rest) sm from library_names where not cjk and char_length(rest) >= 4 and not exists (select 1 from hit) and norm % rest order by sm desc limit 10
  ), a as (select subject, brand, o, len from hit union select subject, brand, o, len from fuzzy),
  k as (select a.subject, a.brand, min(a.o) o, min(a.len) len, null::text country, (select count(*) from library_index i where i.industry = a.subject and i.kind in ('report','market')) n from a group by 1, 2
        union all select a.subject, a.brand, min(a.o), min(a.len), y, (select count(*) from library_index i where i.industry = a.subject and i.country = y and i.kind in ('report','market')) from a, unnest(countries) y where a.o < 3 group by 1, 2, y)
  select coalesce(jsonb_agg(jsonb_build_object('t', case when brand then 'brand' else 'product' end, 'key', subject, 'label', label, 'n', n, 'country', country) order by r), '[]') into out from (
    select k.*, coalesce((select label from library_names x where x.subject = k.subject and x.locale in (loc, 'en') order by x.locale = loc desc limit 1), subject) label, row_number() over (order by k.o, country is null, k.n desc, k.len, k.subject) r from k where n > 0) z where r <= lim;
  return (select coalesce(jsonb_agg(x), '[]') from (select x from jsonb_array_elements(case when n = last and out->0->>'label' is not null and not exists (select 1 from library_synonyms where scope = 'country' and term = n) and c = '[]' then out else c || out end) x limit lim) z);
end $$;

do $$ declare f text; begin
  for f in select oid::regprocedure::text from pg_proc where pronamespace = 'public'::regnamespace and proname like 'library\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Every hour: repair what a trigger missed. Scheduling the same name again only replaces the job.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('library-index-repair', '23 * * * *', 'select public.library_index_repair()');
  else raise notice 'pg_cron is not installed: library_index_repair() is not scheduled'; end if;
end $$;

select public.library_index_rebuild();
analyze public.library_index; analyze public.library_names; analyze public.library_words;
