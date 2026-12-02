-- 083_admin_login_attempts.sql — log of every admin API access attempt + throttle input (NOT YET APPLIED).
-- Written only by api/_lib/admin-auth.js (service key): a failed attempt is an invalid token or a signed-in
-- user who is not on ADMIN_EMAILS; a success is logged at most once per admin per 30 minutes.
-- The same code blocks an IP after 10 failures in 15 minutes and an email after 5 (HTTP 429).
-- Read only by /api/admin-access (service key). RLS on, no policy: browsers with the anon key see nothing. Idempotent.

create table if not exists public.admin_login_attempts (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  email       text,                       -- lower-case; null when the token was not valid
  ip          text,
  success     boolean not null,
  method      text not null default 'bearer',
  detail      text                        -- e.g. 'not_admin GET /api/admin-users', 'invalid_token ...'
);

create index if not exists admin_login_attempts_created_idx on public.admin_login_attempts (created_at desc);
create index if not exists admin_login_attempts_ip_idx      on public.admin_login_attempts (ip, created_at desc) where success = false;
create index if not exists admin_login_attempts_email_idx   on public.admin_login_attempts (email, created_at desc) where success = false;

alter table public.admin_login_attempts enable row level security;
