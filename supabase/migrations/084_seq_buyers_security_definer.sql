-- 084_seq_buyers_security_definer.sql — APPLIED 2026-12-02 (owner OK via admin session).
-- seq_buyers() joins auth.users but was SECURITY INVOKER, so the service_role that the sequences cron uses got
-- "permission denied for table users" (42501). Result: job `sequences` failed on every run since 2026-11-28 (86 of 86),
-- step D (buyer follow-up) never ran. SECURITY DEFINER lets the function read auth.users as its owner (postgres);
-- execute stays limited to service_role (anon/authenticated revoked). Body is unchanged from 080. Idempotent.
-- Effect when applied: step D can now run. Purchases completed in the last 9 days at apply time: 0, so no email went out at once.
-- Revert: create or replace the function again from 080 (SECURITY INVOKER).

create or replace function public.seq_buyers(since timestamptz)
returns table (purchase_key text, kind text, email text, user_id uuid, slug text, locale text, captured_at timestamptz,
               country text, industry text)
language sql stable
security definer
set search_path = public, pg_temp
as $$
  select 'r:' || p.id, 'report'::text, lower(u.email), p.user_id, p.slug, coalesce(p.locale, 'en'), p.captured_at,
         lower(lr.country), lower(lr.industry)
  from purchases p
  join auth.users u on u.id = p.user_id
  left join living_reports lr on lr.id = p.report_id
  where p.status = 'completed' and p.captured_at >= since and u.email is not null
  union all
  select 't:' || p.id, 'transcript', lower(u.email), p.user_id, p.slug, coalesce(p.locale, 'en'), p.captured_at,
         lower(et.market), lower(et.industry)
  from transcript_purchases p
  join auth.users u on u.id = p.user_id
  left join expert_transcripts et on et.id = p.transcript_id
  where p.status = 'completed' and p.captured_at >= since and u.email is not null
  union all
  select 'l:' || p.id, 'list', lower(u.email), p.user_id, p.slug, coalesce(p.locale, 'en'), p.captured_at,
         lower(m.country), lower(m.title)
  from list_purchases p
  join auth.users u on u.id = p.user_id
  left join market_maps m on m.id = p.map_id
  where p.status = 'completed' and p.captured_at >= since and u.email is not null;
$$;

revoke all on function public.seq_buyers(timestamptz) from public, anon, authenticated;
grant execute on function public.seq_buyers(timestamptz) to service_role;
