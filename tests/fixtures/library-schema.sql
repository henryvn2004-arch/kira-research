-- The live tables the library search reads, reduced to the columns it uses (tests/library-search.test.mjs).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
end $$;
create schema if not exists extensions;
create extension if not exists pg_trgm; create extension if not exists unaccent;
create table living_reports (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), published_at timestamptz, slug text unique not null, code text, country text, industry text, industry_code text, segment text, analysis text, stage text, year integer, pages integer, price integer,
  status text not null default 'draft', report_type text, cover_url text, cover_thumb_url text, superseded_by uuid);
create table report_translations (report_id uuid references living_reports on delete cascade, locale text, status text, title text, preview jsonb, full_content jsonb, unique (report_id, locale));
create table expert_transcripts (id uuid primary key default gen_random_uuid(), slug text, market text, industry text, status text, published_at timestamptz, price integer, thumb_url text);
create table expert_transcript_translations (transcript_id uuid references expert_transcripts on delete cascade, locale text, status text, title text, blurb text);
create index on expert_transcript_translations (transcript_id);
create table tax_countries (code text primary key, name text);
create table tax_industries (id uuid primary key default gen_random_uuid(), name text, sector text);
create table tax_competencies (key text primary key, stage text);
create table topics (id uuid primary key default gen_random_uuid(), slug text, title text, year integer, country_code text, industry_id uuid, competency_key text, priority_score integer, status text, report_id uuid, signals jsonb);
grant select on all tables in schema public to service_role;   -- as on Supabase
