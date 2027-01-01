-- 090_geo_hits_summary.sql — APPLIED 2027-01-01. One call for the admin GEO page's AI-visibility numbers.
-- api/admin-geo-hits.js used to page through up to 50,000 rows of geo_hits (1,000 per request, one after the
-- other) and add them up in the function: about 20 seconds for 30 days. The same sums are done here in SQL.
-- Read by the service key only. Idempotent. To undo: drop function public.admin_geo_hits_summary(date, timestamptz, text[]);
create or replace function public.admin_geo_hits_summary(p_day date, p_since timestamptz, p_refs text[])
returns jsonb
language sql stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'bots', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'day', day, 'n', n) order by day)
      from (select bot_or_ref as name, kind, day, sum(count)::bigint as n
            from public.geo_hits where day >= p_day group by bot_or_ref, kind, day) b), '[]'::jsonb),
    'top_paths', coalesce((
      select jsonb_agg(jsonb_build_object('path', path, 'total', total) order by total desc, path)
      from (select path, sum(count)::bigint as total
            from public.geo_hits where day >= p_day group by path order by total desc, path limit 15) p), '[]'::jsonb),
    'referrals', coalesce((
      select jsonb_agg(jsonb_build_object('src', u.r, 'visits', coalesce(c.n, 0)) order by u.i)
      from unnest(p_refs) with ordinality as u(r, i)
      left join (select src, count(*) as n from public.site_events
                 where event = 'pageview' and at >= p_since and src = any(p_refs) group by src) c on c.src = u.r), '[]'::jsonb)
  );
$$;

revoke all on function public.admin_geo_hits_summary(date, timestamptz, text[]) from public, anon, authenticated;
grant execute on function public.admin_geo_hits_summary(date, timestamptz, text[]) to service_role;
