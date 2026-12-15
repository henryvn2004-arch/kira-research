-- 085_funnel_engaged_weekly.sql — real visitors and a weekly funnel for /en/admin/funnel.
--  * site_events accepts `engaged`: sent once per tab by /js/track.js after a real interaction or 15 s visible.
--    Most "direct" one-pageview sessions since late November are scripts with a browser user agent; they never
--    send `engaged`, so the funnel can show people separately from them.
--  * Market-map pages count as research (pageview kind `market_map` from this migration on; older rows are matched
--    by path, as they were stored with kind `other`).
--  * funnel_summary(): adds the `engaged` step (sessions that sent it; zero for days before this went live).
--  * funnel_weekly(): sessions per week (Monday, UTC) for each step, from visit to purchase.
-- Idempotent. Apply by hand (MCP or dashboard), like every migration here.

alter table public.site_events drop constraint if exists site_events_event_check;
alter table public.site_events add constraint site_events_event_check check (event in (
  'pageview', 'search', 'request_email', 'waitlist', 'lead',
  'buy_click', 'begin_checkout', 'paypal_cancel', 'purchase', 'sign_up', 'login', 'lock_hit', 'preview_page',
  'engaged'));

create or replace function public.funnel_summary(p_from timestamptz, p_to timestamptz default now())
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  with ev as (select * from site_events where at >= p_from and at < p_to),
  s as (
    select sid,
      bool_or(event = 'pageview') as visited,
      bool_or(event = 'engaged') as engaged,
      bool_or(event = 'search' or (event = 'pageview' and (kind in ('library', 'report', 'market_map')
              or path ~ '^/(en|ja|ko|zh)/market-maps(/|$)'))) as researched,
      bool_or(event = 'pageview' and kind = 'report') as opened,
      bool_or(event in ('request_email', 'waitlist', 'lead')) as raised,
      (array_agg(src order by at) filter (where src is not null))[1] as src,
      (array_agg(locale order by at) filter (where locale is not null))[1] as locale
    from ev group by sid
  )
  select jsonb_build_object(
    'steps', (select jsonb_build_object(
        'visited',    count(*) filter (where visited),
        'engaged',    count(*) filter (where visited and engaged),
        'researched', count(*) filter (where visited and researched),
        'opened',     count(*) filter (where visited and opened),
        'raised',     count(*) filter (where visited and raised)) from s),
    'engaged_since', (select min(at) from site_events where event = 'engaged'),
    'by_source', (select coalesce(jsonb_agg(x order by x.visitors desc), '[]'::jsonb) from (
        select coalesce(src, 'direct') as source, count(*) filter (where visited) as visitors,
               count(*) filter (where visited and engaged) as engaged,
               count(*) filter (where visited and raised) as raised from s group by 1) x),
    'by_locale', (select coalesce(jsonb_agg(x order by x.visitors desc), '[]'::jsonb) from (
        select coalesce(locale, 'other') as locale, count(*) filter (where visited) as visitors,
               count(*) filter (where visited and engaged) as engaged,
               count(*) filter (where visited and raised) as raised from s group by 1) x),
    'by_day', (select coalesce(jsonb_agg(d order by d.day), '[]'::jsonb) from (
        select (at at time zone 'UTC')::date as day,
               count(distinct sid) filter (where event = 'pageview') as visitors,
               count(distinct sid) filter (where event = 'engaged') as engaged,
               count(*) filter (where event = 'pageview') as pageviews
        from ev group by 1) d),
    'top_pages', (select coalesce(jsonb_agg(p), '[]'::jsonb) from (
        select path, count(distinct sid) as visitors from ev
        where event = 'pageview' and kind = 'report' group by path order by 2 desc, 1 limit 10) p),
    'signups', (select coalesce(jsonb_object_agg(event, c), '{}'::jsonb) from (
        select event, count(*) as c from ev where event in ('request_email', 'waitlist', 'lead') group by 1) q),
    'searches', (select jsonb_build_object('total', count(*), 'no_hit', count(*) filter (where hit is false))
                 from ev where event = 'search')
  );
$$;

-- One row per week (Monday, UTC), newest last: distinct sessions per step.
create or replace function public.funnel_weekly(p_weeks int default 12)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  with ev as (
    select * from site_events
    where at >= date_trunc('week', now() at time zone 'UTC') at time zone 'UTC' - make_interval(weeks => greatest(1, least(p_weeks, 52)) - 1)
  ),
  s as (
    select date_trunc('week', min(at) at time zone 'UTC')::date as week, sid,
      bool_or(event = 'pageview') as visited,
      bool_or(event = 'engaged') as engaged,
      bool_or(event = 'search' or (event = 'pageview' and (kind in ('library', 'report', 'market_map')
              or path ~ '^/(en|ja|ko|zh)/market-maps(/|$)'))) as researched,
      bool_or(event = 'lock_hit') as lock_hit,
      bool_or(event = 'buy_click') as buy_click,
      bool_or(event = 'begin_checkout') as begin_checkout,
      bool_or(event = 'purchase') as purchase,
      bool_or(event in ('request_email', 'waitlist', 'lead')) as raised
    from ev group by sid
  )
  select coalesce(jsonb_agg(w order by w.week), '[]'::jsonb) from (
    select week,
      count(*) filter (where visited) as visited,
      count(*) filter (where engaged) as engaged,
      count(*) filter (where researched) as researched,
      count(*) filter (where lock_hit) as lock_hit,
      count(*) filter (where raised) as raised,
      count(*) filter (where buy_click) as buy_click,
      count(*) filter (where begin_checkout) as begin_checkout,
      count(*) filter (where purchase) as purchase
    from s group by week) w;
$$;

revoke all on function public.funnel_summary(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.funnel_weekly(int) from public, anon, authenticated;
