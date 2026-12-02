# Crawl cost: cache and bots (2026-12-02)

Observability 2026-12-02 00:00-15:30 UTC: ~52.7K requests, ~40K function runs, function FOT ~0.25 GB. Bots: amazonbot 13.5K, meta-webindexer 5.2K, googlebot 3.3K, bingbot 1.2K, perplexitybot 789. `/api/market-maps` 26.4K (50%), `/api/ssr` 8.4K, `/api/geo` 2.7K, `/_vercel/insights/view` 1.3K.
Goal: prevention. Googlebot, Bing and the answer bots (ChatGPT-User, OAI-SearchBot, Claude-User, Claude-SearchBot, PerplexityBot) stay allowed (GEO).

## Finding 1: vercel.json header rules replace the handler's Cache-Control
The rules for `/(en|ja|ko|zh)/reports|insights|markets|market-maps|trade/...` set `s-maxage=600` and win over what `api/market-maps.js`, `api/geo.js` and `api/_lib/ssr.js` set (same effect `api/listing.js` documents). So the "1 hour" in market-maps was really 10 minutes, and ~3,000 map pages x 4 languages expire before a crawler returns. `Vercel-CDN-Cache-Control` is not touched by those rules, so the handlers now set it themselves (same pattern as `listing.js`, `home.js`, `econ-page.js`).

## Finding 2: errors and empty answers were cached
- Supabase REST timed out (HTTP 522) on prod on 2026-12-01/02 (385+ runs of `/api/geo` alone; `/api/library-list`, `segment-reports`, `preview-html`, `insight`, `transcript`, `ssr`...). The database itself reports ACTIVE_HEALTHY: look at Supabase API load/limits.
- 15 JSON handlers set `Cache-Control: public, s-maxage=...` before the query, so their 500 was cached too (library-list: 10 min + stale 1 h). Now `no-store` on 500.
- `market-maps` turned a failed index read into an empty hub / 404 and cached it; now short cache (60 s) when the read failed. `ssr` fallback template (Supabase failed) is kept 30 s at the CDN so a crawler wave does not wait on a timing-out database 1 by 1.

## Table (before = measured/read from code; after = set by this PR; function-run saving is an estimate, not measured)
| Endpoint | CDN life before | After | Saving (estimate) |
|---|---|---|---|
| market-maps map / country / hub pages | 600 s (vercel.json wins) | 86,400 s + 3 d stale | revisits within a day become HIT: the biggest cut, likely 30-50% of its runs when crawlers revisit; first visit of an unseen URL is a miss anyway |
| market-maps degraded or 404 | 600 s | 60 s | avoids serving empty hub for hours |
| ssr: report / insight / transcript / coming-soon | 600 s | 21,600 s + 1 d stale | similar, smaller |
| ssr 404 | 600 s | 600 s (unchanged) | |
| geo: markets / market / trade | 600 s | 21,600 s + 1 d stale | similar |
| library-list, insights-list, library-report, transcript(-list), insight, topic*, econ*, market-data, moves, chain*, company-list: success | own s-maxage (60-86,400 s) | unchanged | |
| same, HTTP 500 | cached with success TTL | no-store | stops error pages living 10-60 min |
| segment-reports | 86,400 s (already) | unchanged | |
| preview-html | 3,600 s | unchanged (5-page cut stays server-side) | |
| sitemap(s) | 3,600 s + 1 d stale | unchanged | |
Cannot be cached: POST/purchase/auth/admin/`track`/`library-pdf`/`library-content`/`transcript-content`/`library-my-purchases`/`subscription`/`list-download` (per user or entitlement), `moves` when signed in (already private).
Trade-off: a published change (new report, price, switch such as `marketmaps.indexing_enabled`) can show up to 6 h (reports, markets) or 24 h (market maps) late, plus one stale view. To push one URL out sooner, redeploy or purge the CDN in Vercel (Settings > Caching).

## Not done
- Query normalisation (`utm_*`, `gclid`, `fbclid`): the CDN key includes the query. market-maps already 308-redirects unknown params and keeps tracking params on the URL. Stripping them would need edge middleware (one invocation per request, which costs more than it saves) or `vercel.json` rules that cannot drop params. Left as is; it only matters for ad/social clicks.
- Crawl-delay: Google and Bing ignore it; for non-Google bots the Firewall Deny the founder is adding is stronger. Proposal if wanted: `Crawl-delay: 10` in a group for `bingbot`, `meta-webindexer`, `Amazonbot`; not added (ambiguous, and Amazonbot is being denied).
- robots.txt today: `*` open except `/api/`, admin, auth; named groups (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot, Perplexity-User, Applebot, GPTBot, ClaudeBot, CCBot, Google-Extended, Applebot-Extended, meta-externalagent) open; Bytespider blocked. Amazonbot and meta-webindexer fall under `*` (allowed). robots.txt is a request, not enforcement: scrapers ignore it.
- ISR: none used (no `isr`/`prerender` config, pages are functions + CDN cache), so no per-write ISR cost. Do not add ISR for the ~3,000 map pages.
- Builds: no `ignoreCommand` in `vercel.json`, so every PR branch builds a preview. Option for the founder in Vercel > Settings > Git > Ignored Build Step (only build `main`, or branches that change `public/`, `api/`, `vercel.json`); not set here because it can silently stop deploys.

## Finding 3: analytics script
`public/js/nav.js` injected `/_vercel/insights/script.js` on every public page. That is **Web Analytics** (beacon `/_vercel/insights/view`, the 1.3K events), not Speed Insights (`/_vercel/speed-insights/*`, never loaded; no `@vercel/speed-insights` package). Removed in this PR. The founder turns the add-on off in Vercel > Analytics (and Speed Insights) at the same time. GA4 and `/js/track.js` stay. `nav.js` is revalidated on every load (no `?v=` used), so no version bump is needed.

## DB load (branch `claude/kira-db-load`, after the 522 outage of 2026-12-02)
Supabase (Nano, 0.5 GB RAM, 60 connections) stopped answering REST from about 06:00 VN; restarted 23:08 VN. Supabase edge logs 14:00-15:55 UTC: market_maps 1,336 calls, market_map_names 939, app_config 722, living_reports 554, insights 514, expert_transcripts 326, tax_countries 290, all 522.
What in the code feeds that:
- The market-map index (`api/_lib/market-map/hub.js`) is ~4,200 rows read in ranges of 1,000 twice (rows + a service-slug query) = ~10 calls, plus the names table, per function instance every 10 minutes; a failed or empty read was not remembered, so during an outage every request rebuilt it again (and waited up to ~20 s for the 522).
- No Supabase call in the hot handlers had a timeout, so a slow database held the function for 20-30 s (memory GB-hours).
- `getConfig` (`app_config`) reads once a minute per instance; `geo.js` `cached()` retried the database on every request after a failure.
Changes: 8 s timeout on the Supabase reads of market-maps, ssr, listing, library-list, library-report, insight(s), soon, geo (config 3 s); index TTL 30 min; a failed index read serves the last good index and leaves the database alone for 30 s (`geo.js` memo: same); names keep the last good copy; market-maps answers 503 + Retry-After (never cached, never a 404 or empty page) when the database did not answer; success headers add `stale-if-error=604800` (CDN support for this directive is not confirmed, harmless if ignored). Test: `tests/market-maps-stale.test.mjs`.
Not changed: Supabase plan, migrations, queries themselves (no LIMIT/column cuts yet: the index already selects only 12 short columns), other `/api` handlers with their own Supabase helper (~80 files) have no timeout yet.
Before/after numbers: measure after deploy from Supabase edge logs (calls per hour to `/rest/v1/market_maps`) and Vercel function duration; not measured here.
## Update (founder, 2026-12-02): script restored
The founder kept the Vercel analytics add-on (Speed Insights Plus). The `nav.js` injection of `/_vercel/insights/script.js` is back exactly as before PR #220 (branch `claude/kira-speed-insights-restore`). The other #220 changes stay. No `?v=` exists on any `nav.js` tag and `/js/*` is revalidated on every load, so there is nothing to bump.
