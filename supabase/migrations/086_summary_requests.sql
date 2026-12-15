-- 086_summary_requests.sql — NOT APPLIED (owner applies by hand; workplan item 5, 2026-12-15).
-- "Email me the free summary (PDF)" on locked report pages (api/summary-request.js). One row per request: who asked,
-- for which report and language, and the token of the download link mailed to them. The PDF itself holds only the
-- free preview pages (api/_lib/summary-pdf.js). Rows are read and written by the service role only (RLS on, no policy).
-- Idempotent. Revert: drop table public.summary_requests;

create table if not exists public.summary_requests (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  email         text not null check (char_length(email) between 3 and 200),
  slug          text not null,
  report_id     uuid references public.living_reports(id) on delete set null,
  locale        text not null default 'en' check (locale in ('en', 'ja', 'ko', 'zh')),
  token         text not null unique,
  ip_address    text,
  attribution   jsonb,
  sent_at       timestamptz,
  downloads     integer not null default 0,
  first_download_at timestamptz
);

create index if not exists summary_requests_email_created_idx on public.summary_requests (email, created_at desc);
create index if not exists summary_requests_ip_created_idx on public.summary_requests (ip_address, created_at desc);
create index if not exists summary_requests_slug_idx on public.summary_requests (slug);

alter table public.summary_requests enable row level security;
revoke all on public.summary_requests from anon, authenticated;
