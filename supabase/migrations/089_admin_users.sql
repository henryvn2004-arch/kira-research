-- 089_admin_users.sql — admins added from /en/admin/access, next to the ADMIN_EMAILS env var (APPLIED 2027-01-01).
-- Read and written only with the service key (api/_lib/admin-auth.js, api/admin-access.js). RLS on, no policy:
-- browsers with the anon or signed-in key see nothing. Emails in ADMIN_EMAILS stay 'owner' whatever this table says.
-- role: 'owner' may read and write, 'member' may only read. Idempotent.
-- To undo: drop table if exists public.admin_users;  (only the ADMIN_EMAILS admins are left)

create table if not exists public.admin_users (
  email       text primary key check (email = lower(email)),
  role        text not null default 'member' check (role in ('owner', 'member')),
  active      boolean not null default true,
  created_at  timestamptz default now(),
  created_by  text,
  note        text
);

alter table public.admin_users enable row level security;
