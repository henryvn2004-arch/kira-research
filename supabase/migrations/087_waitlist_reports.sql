-- ============================================================
-- KIRA RESEARCH — waitlist_reports (UX S1, 2026-12-21)
-- Which report (and licence) a reader asked to be told about while buying is off.
-- `waitlist` keeps one row per email, so a second report request would be lost;
-- this table keeps one row per (email, report). Written by /api/waitlist with the
-- service key; RLS on with no policies = no access for anon/authenticated.
-- Idempotent: safe to re-run.
-- ============================================================

create table if not exists public.waitlist_reports (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  report_code  text not null default '',   -- report code (e.g. VN-TRV-XPL-D26-01), or its slug; '' = licence choice only
  report_slug  text,
  licence      text check (licence in ('single','team','company')),
  locale       text,
  source       text,
  attribution  jsonb,
  created_at   timestamptz not null default now()
);

create unique index if not exists waitlist_reports_email_report_key
  on public.waitlist_reports (lower(email), report_code);
create index if not exists waitlist_reports_report_idx
  on public.waitlist_reports (report_code);

alter table public.waitlist_reports enable row level security;
