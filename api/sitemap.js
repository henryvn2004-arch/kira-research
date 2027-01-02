// ============================================================
// KIRA RESEARCH — api/sitemap.js
//
// Dynamic sitemap endpoint backing /sitemap.xml + /sitemap-{locale}.xml.
//
//   GET /api/sitemap                  → sitemap index listing 4 per-locale sitemaps
//   GET /api/sitemap?locale=en        → full urlset for EN (static + reports + insights)
//   GET /api/sitemap?locale=ja        → full urlset for JA
//   GET /api/sitemap?locale=ko        → full urlset for KO
//   GET /api/sitemap?locale=zh        → full urlset for ZH (Simplified Chinese)
//   GET /api/sitemap?type=market-reports&locale=en&page=1 → market report pages, 5,000 a file (served as /sitemap.xml?type=...; empty while
//                                       marketreports.indexing_enabled is off)
//   GET /api/sitemap?type=market-maps[&locale=ja|ko|zh] → market-map hub + country hubs + indexable maps (EN by default; ja/ko/zh only translated + current ones; empty while the switch is off)
//
// Wired up via vercel.json rewrites:
//   /sitemap.xml         → /api/sitemap
//   /sitemap-en.xml      → /api/sitemap?locale=en
//   /sitemap-ja.xml      → /api/sitemap?locale=ja
//   /sitemap-ko.xml      → /api/sitemap?locale=ko
//   /sitemap-zh.xml      → /api/sitemap?locale=zh
//   /sitemap-market-maps.xml → /api/sitemap?type=market-maps (and -ja / -ko / -zh)
//
// Each <url> entry in a per-locale sitemap carries <xhtml:link rel="alternate"
// hreflang="..."> annotations pointing to the equivalent URL in the other
// two locales. Google strongly prefers sitemap-based hreflang signals over
// per-page <link> tags, so this is our primary hreflang mechanism.
//
// CDN-cached for 1h (s-maxage=3600) with 24h stale-while-revalidate, so the
// DB only gets hit at most once per hour per locale per edge region.
// ============================================================

import { NOT_MARKET } from './_lib/report-kind.js';
import { coverage, countryIndexable, pairIndexable } from './_lib/econ/coverage.js';
import { mapsOn } from './_lib/bizdirect-cite.js';
import { getConfig } from './_lib/config.js';
import { i18nCurrent } from './_lib/market-map/gate.js';
import { INVESTOR_SLUG, HOST_SLUG } from './_lib/moves/alerts.js';
import { movesOn } from './_lib/moves/public.js';
import { companiesOn } from './_lib/company-pages.js';
import { listHubs, tradeIndex, tradeTopicIndexable, topicSlug, countries, slugOf } from './_lib/geo.js';

const SUPABASE_URL         = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

const ORIGIN     = 'https://kiraresearch.com';
const LOCALES    = ['en', 'ja', 'ko', 'zh', 'tw'];
const SUPPORTED  = new Set(LOCALES);
// hreflang value per locale (Simplified Chinese is zh-Hans; the URL prefix stays /zh/).
const HREFLANG   = { en: 'en', ja: 'ja', ko: 'ko', zh: 'zh-Hans', tw: 'zh-Hant' };
const X_DEFAULT  = 'en';

// Static pages present in every locale. Path is relative to /<locale>.
// changefreq/priority are advisory; we set them once here per page type.
const STATIC_PAGES = [
  { path: '',                                     changefreq: 'weekly',  priority: '1.0' },  // homepage
  { path: 'library',                              changefreq: 'daily',   priority: '0.9' },
  { path: 'insights/',                            changefreq: 'daily',   priority: '0.8' },
  { path: 'about',                                changefreq: 'monthly', priority: '0.6' },
  { path: 'methodology',                          changefreq: 'monthly', priority: '0.6' },
  { path: 'pricing',                              changefreq: 'monthly', priority: '0.6' },
  { path: 'industries',                           changefreq: 'weekly',  priority: '0.7' },
  { path: 'contact',                              changefreq: 'yearly',  priority: '0.4' },
  { path: 'site-map',                             changefreq: 'monthly', priority: '0.3' },
  { path: 'privacy',                              changefreq: 'yearly',  priority: '0.3' },
  { path: 'terms',                                changefreq: 'yearly',  priority: '0.3' },
  { path: 'refund-policy',                        changefreq: 'yearly',  priority: '0.3' },
  { path: 'experts/',                             changefreq: 'monthly', priority: '0.7' }
];

// ── Supabase helper (read-only, anon-safe with service key) ──
async function sb(path) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    // Allow sitemap to work even with no DB configured — fall back to static-only.
    return { rows: [] };
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: {
        'apikey':        SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type':  'application/json'
      }
    });
    if (!res.ok) return { rows: [] };  // sitemap should never fail — better empty than 500
    return { rows: await res.json() };
  } catch {
    return { rows: [] };
  }
}

// ── XML helpers ──
function xmlEscape(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Build one <url> entry with hreflang alternates pointing to /<otherLocale>/<sameSubpath>.
function urlEntry({ subPath, locale, lastmod, changefreq, priority, noAlternates, locales = LOCALES }) {
  const loc = `${ORIGIN}/${locale}/${subPath}`;
  const alternates = noAlternates ? '' : locales
    .map(l => `    <xhtml:link rel="alternate" hreflang="${HREFLANG[l]}" href="${xmlEscape(`${ORIGIN}/${l}/${subPath}`)}"/>`)
    .join('\n');
  const xDefault = noAlternates ? '' : `    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(`${ORIGIN}/${X_DEFAULT}/${subPath}`)}"/>`;
  const lastmodTag = lastmod ? `\n    <lastmod>${xmlEscape(lastmod)}</lastmod>` : '';
  return [
    '  <url>',
    `    <loc>${xmlEscape(loc)}</loc>${lastmodTag}`,
    changefreq ? `    <changefreq>${changefreq}</changefreq>` : null,
    priority ? `    <priority>${priority}</priority>` : null,
    alternates || null,
    xDefault || null,
    '  </url>'
  ].filter(Boolean).join('\n');
}

function setXmlHeaders(res) {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  // 1h CDN cache, 24h stale-while-revalidate. Aggressive enough to dodge cold-starts
  // while still being fresh enough that newly-published reports show up within an hour.
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
}

// ── Sitemap index (default, no locale param) ──
function buildIndex(withMaps = false, marketReports = 0) {
  const today = new Date().toISOString().slice(0, 10);
  const entries = LOCALES.map(loc => [
    '  <sitemap>',
    `    <loc>${ORIGIN}/sitemap-${loc}.xml</loc>`,
    `    <lastmod>${today}</lastmod>`,
    '  </sitemap>'
  ].join('\n')).join('\n');
  // Market maps: its own file (about 3,000 URLs), listed only while marketmaps.indexing_enabled is on.
  // One file per language (ja/ko/zh hold only maps whose translation is current and whose title is translated).
  const mm = withMaps ? ['', '-ja', '-ko', '-zh'].map((sfx) => ['  <sitemap>', `    <loc>${ORIGIN}/sitemap-market-maps${sfx}.xml</loc>`, `    <lastmod>${today}</lastmod>`, '  </sitemap>'].join('\n')).join('\n') : '';
  // Market reports: up to 32,000 pages per language do not fit in one answer (4.5 MB), so files of MR_PAGE pages.
  const mr = LOCALES.flatMap((loc) => Array.from({ length: Math.ceil(marketReports / MR_PAGE) }, (_, i) => ['  <sitemap>', `    <loc>${xmlEscape(`${ORIGIN}/sitemap.xml?type=market-reports&locale=${loc}&page=${i + 1}`)}</loc>`, `    <lastmod>${today}</lastmod>`, '  </sitemap>'].join('\n'))).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries,
    mm || null,
    mr || null,
    '</sitemapindex>'
  ].filter(Boolean).join('\n');
}

// ── Market reports: only while marketreports.indexing_enabled is on. hreflang is in the head of each page.
const MR_PAGE = 5000;
async function marketReportCount() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !(await getConfig('marketreports.indexing_enabled'))) return 0;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/living_reports?status=eq.published&report_type=eq.M&select=id&limit=1`, {
    headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`, Prefer: 'count=exact' }
  });
  return parseInt((r.headers.get('content-range') || '').split('/')[1], 10) || 0;
}
async function buildMarketReports(locale, page) {
  let rows = [];
  if (await getConfig('marketreports.indexing_enabled')) {
    const from = (page - 1) * MR_PAGE;
    const parts = await Promise.all(Array.from({ length: MR_PAGE / 1000 }, (_, i) => sb(
      `living_reports?status=eq.published&report_type=eq.M&select=slug,updated_at,report_translations(status)&report_translations.locale=eq.${locale}&order=id.asc&limit=1000&offset=${from + i * 1000}`)));
    rows = parts.flatMap((p) => p.rows).filter((x) => x.report_translations?.[0]?.status === 'published');
  }
  const urls = rows.map((x) => urlEntry({ subPath: `reports/${x.slug}`, locale, lastmod: x.updated_at ? x.updated_at.slice(0, 10) : null, changefreq: 'monthly', priority: '0.6', noAlternates: true }));
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>'].join('\n');
}

// Every row of a query (PostgREST answers at most 1,000 rows at a time): pages of 1,000, stable order by id.
async function sbPaged(path) {
  const all = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { rows } = await sb(`${path}&order=id.asc&limit=1000&offset=${from}`);
    all.push(...rows);
    if (rows.length < 1000) break;
  }
  return { rows: all };
}

// ── Per-locale sitemap (full urlset) ──
async function buildLocale(locale) {
  const urls = [];

  // 1) Static pages
  for (const page of STATIC_PAGES) {
    urls.push(urlEntry({
      subPath:    page.path,
      locale,
      changefreq: page.changefreq,
      priority:   page.priority
    }));
  }

  // 2) Reports — join living_reports with report_translations for this locale.
  //    A report is included if its base row is published AND a translation in
  //    the target locale is published. (We don't surface untranslated reports
  //    in a locale's sitemap — they don't have content to serve.)
  const reportQs =
    `status=eq.published&${NOT_MARKET}` +   // market reports have their own files (buildMarketReports)
    `&select=slug,updated_at,report_translations!inner(locale,status,updated_at)` +
    `&report_translations.locale=eq.${locale}` +
    `&report_translations.status=eq.published`;
  const { rows: reports } = await sbPaged(`living_reports?${reportQs}`);
  for (const r of reports) {
    // Pick the more recent of base updated_at vs translation updated_at as lastmod.
    const trans = Array.isArray(r.report_translations) && r.report_translations[0];
    const lastmod = (trans && trans.updated_at && trans.updated_at > r.updated_at)
      ? trans.updated_at
      : r.updated_at;
    urls.push(urlEntry({
      subPath:    `reports/${r.slug}`,
      locale,
      lastmod:    lastmod ? lastmod.slice(0, 10) : null,
      changefreq: 'monthly',
      priority:   '0.8'
    }));
  }

  // 3) Insights — same join pattern, but also gate published_at <= now() so
  //    a scheduled-future insight doesn't leak into search engines early.
  const nowIso = new Date().toISOString();
  const insightQs =
    'status=eq.published' +
    `&published_at=lte.${encodeURIComponent(nowIso)}` +
    `&select=slug,updated_at,insight_translations!inner(locale,status,updated_at)` +
    `&insight_translations.locale=eq.${locale}` +
    `&insight_translations.status=eq.published`;
  const { rows: insights } = await sbPaged(`insights?${insightQs}`);
  for (const i of insights) {
    const trans = Array.isArray(i.insight_translations) && i.insight_translations[0];
    const lastmod = (trans && trans.updated_at && trans.updated_at > i.updated_at)
      ? trans.updated_at
      : i.updated_at;
    urls.push(urlEntry({
      subPath:    `insights/${i.slug}`,
      locale,
      lastmod:    lastmod ? lastmod.slice(0, 10) : null,
      changefreq: 'monthly',
      priority:   '0.6'
    }));
  }

  // 3b) Kira Experts transcripts (migration 044) — the listing plus every published
  //     transcript that has a translation in this locale.
  urls.push(urlEntry({ subPath: 'experts/transcripts/', locale, changefreq: 'weekly', priority: '0.7' }));
  const transcriptQs =
    'status=eq.published' +
    '&select=slug,updated_at,expert_transcript_translations!inner(locale,status,updated_at)' +
    `&expert_transcript_translations.locale=eq.${locale}` +
    '&expert_transcript_translations.status=eq.published';
  const { rows: transcripts } = await sbPaged(`expert_transcripts?${transcriptQs}`);
  for (const tr of transcripts) {
    const t = Array.isArray(tr.expert_transcript_translations) && tr.expert_transcript_translations[0];
    const lastmod = (t && t.updated_at && t.updated_at > tr.updated_at) ? t.updated_at : tr.updated_at;
    urls.push(urlEntry({
      subPath:    `experts/transcripts/${tr.slug}`,
      locale,
      lastmod:    lastmod ? lastmod.slice(0, 10) : null,
      changefreq: 'monthly',
      priority:   '0.6'
    }));
  }

  // 3c) S20 SEO test: the coming-soon pages of the topics flagged `signals.seo_test` (English only,
  //     no hreflang because their JA/KO/ZH twins stay noindex). A topic drops out once it has a report.
  if (locale === 'en') {
    const { rows: seoTopics } = await sb(
      'topics?status=neq.rejected&report_id=is.null&signals->>seo_test=eq.true&select=slug&order=slug.asc&limit=1000'
    );
    for (const t of seoTopics) {
      urls.push(urlEntry({ subPath: `reports/${t.slug}`, locale, changefreq: 'weekly', priority: '0.5', noAlternates: true }));
    }
  }

  // 3d) Kira Data pages (D7) that pass the data check (api/_lib/econ/coverage.js): the index, market pages with
  //     enough indicators, corridor pages with enough links or a published move, and the moves feed once a move
  //     is published. Every locale, with hreflang (the pages are translated).
  // No /tw/ data or market pages yet (vercel.json sends those to /en/), so tw is neither listed nor named as an alternate.
  const dataLocales = LOCALES.filter((l) => l !== 'tw');
  if (locale !== 'tw') try {
    const cov = await coverage();
    const [{ rows: countries }, { rows: moves }] = await Promise.all([
      sb('tax_countries?select=code,name'),
      sb('company_events?status=eq.published&select=host_country,investor_country&limit=5000')
    ]);
    const slugOf = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    urls.push(urlEntry({ subPath: 'data/', locale, locales: dataLocales, changefreq: 'weekly', priority: '0.6' }));
    for (const c of countries) {
      if (countryIndexable(cov, c.code)) urls.push(urlEntry({ subPath: `data/${slugOf(c.name)}`, locale, locales: dataLocales, changefreq: 'weekly', priority: '0.6' }));
    }
    if (movesOn() && moves.length) urls.push(urlEntry({ subPath: 'data/moves', locale, locales: dataLocales, changefreq: 'daily', priority: '0.5' }));
    for (const [inv, invSlug] of movesOn() ? Object.entries(INVESTOR_SLUG) : []) {
      for (const [host, hostSlug] of Object.entries(HOST_SLUG)) {
        if (inv === host) continue;
        const n = moves.filter((m) => m.host_country === host && m.investor_country === inv).length;
        if (pairIndexable(cov, inv, host, n)) urls.push(urlEntry({ subPath: `data/${invSlug}-in-${hostSlug}`, locale, locales: dataLocales, changefreq: 'weekly', priority: '0.5' }));
      }
    }
  } catch (err) {
    console.error('[sitemap] data pages skipped:', err.message);   // never fail the sitemap over one section
  }

  // 3e) GEO hubs (G4/G7): hubs and trade pages that are indexable in THIS language (ja/ko/zh only once their
  //     translated rows meet the same thresholds). lastmod = newest row behind the page. The pages carry their
  //     own hreflang tags, so no alternates here.
  if (locale !== 'tw') try {
    const [hubs, cos, trade] = await Promise.all([listHubs(), countries(), tradeIndex(locale)]);
    const withHubs = new Set(hubs.filter((h) => h.byLocale[locale]).map((h) => h.code));
    if (withHubs.size) urls.push(urlEntry({ subPath: 'markets', locale, changefreq: 'weekly', priority: '0.6', noAlternates: true }));
    for (const co of cos) {
      if (withHubs.has(co.code)) urls.push(urlEntry({ subPath: `markets/${slugOf(co.name)}`, locale, changefreq: 'weekly', priority: '0.6', noAlternates: true }));
    }
    for (const h of hubs) {
      const co = cos.find((c) => c.code === h.code);
      if (h.byLocale[locale] && co) urls.push(urlEntry({ subPath: `markets/${slugOf(co.name)}/${h.segment}`, locale, lastmod: h.updated ? h.updated.slice(0, 10) : null, changefreq: 'weekly', priority: '0.6', noAlternates: true }));
    }
    for (const ind of trade.idx.values()) {
      let any = false;
      for (const [topic, claims] of ind.topics) {
        if (!tradeTopicIndexable(claims, topic)) continue;
        any = true;
        const lm = claims.reduce((m, c) => (c.updated_at > m ? c.updated_at : m), '');
        urls.push(urlEntry({ subPath: `trade/${ind.slug}/${topicSlug(topic)}`, locale, lastmod: lm ? lm.slice(0, 10) : null, changefreq: 'weekly', priority: '0.5', noAlternates: true }));
      }
      if (any) urls.push(urlEntry({ subPath: `trade/${ind.slug}`, locale, changefreq: 'weekly', priority: '0.5', noAlternates: true }));
    }
  } catch (err) {
    console.error('[sitemap] geo pages skipped:', err.message);
  }

  // 3f) Market maps: their own file, /sitemap-market-maps.xml (see buildMarketMaps), referenced from the sitemap index.

  // 4) Company pages — EN-only URL pattern (JA/KO rewrites to same _view template)
  //    Only include EN locale to avoid duplicate sitemap entries for the same content.
  if (locale === 'en' && companiesOn()) {
    // Join entities to get per-company country_code for correct URL paths
    const companyQs = 'select=slug,updated_at,entities!inner(country_code)&order=updated_at.desc&limit=5000';
    const { rows: companies } = await sb(`company_reports?${companyQs}`);
    // Unified search landing + per-country directory index pages
    urls.push(urlEntry({ subPath: 'companies/',     locale, changefreq: 'weekly',  priority: '0.7' }));
    urls.push(urlEntry({ subPath: 'companies/vn/',  locale, changefreq: 'weekly',  priority: '0.6' }));
    urls.push(urlEntry({ subPath: 'companies/jp/',  locale, changefreq: 'weekly',  priority: '0.6' }));
    for (const c of companies) {
      if (!c.slug) continue;
      const countryCode = (c.entities?.country_code || 'VN').toLowerCase();
      urls.push(urlEntry({
        subPath:    `companies/${countryCode}/${c.slug}`,
        locale,
        lastmod:    c.updated_at ? c.updated_at.slice(0, 10) : null,
        changefreq: 'monthly',
        priority:   '0.5',
      }));
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    urls.join('\n'),
    '</urlset>'
  ].join('\n');
}

// ── Market maps sitemaps (migration 070, 073): /sitemap-market-maps.xml (English) and -ja / -ko / -zh, only while setting marketmaps.indexing_enabled is on ──
// Each file lists the hub, every country hub that has at least one indexable map and every indexable map in that language. The stats JSON
// is not read here (3,000 blobs): the loader's `indexable` column (same gate as api/_lib/market-map/gate.js) plus >= 50 companies decide;
// the page itself still re-checks the full gate and sets robots on its own. A ja/ko/zh URL is listed only when its commentary translation
// is current (i18n[loc].src_built_at = commentary_built_at) and its segment title has a translated name (market_map_names), the same
// two conditions the page uses. hreflang alternates are written in the page head (they list only languages that are indexable for that page).
async function buildMarketMaps(loc = 'en') {
  const urls = [];
  if (mapsOn() && await getConfig('marketmaps.indexing_enabled')) {
    const cols = loc === 'en' ? 'slug,country,updated_at' : `slug,country,segment_key,updated_at,cb:commentary_built_at,src:i18n->${loc}->>src_built_at`;
    let { rows } = await sbPaged(`market_maps?status=eq.published&indexable=eq.true&n_companies=gte.50&select=${cols}`);
    if (loc !== 'en') {
      const named = new Set();
      for (let from = 0; from < 50000; from += 1000) {
        const r = (await sb(`market_map_names?kind=eq.segment&lang=eq.${loc}&order=key.asc&limit=1000&offset=${from}&select=key`)).rows;
        r.forEach((x) => named.add(x.key));
        if (r.length < 1000) break;
      }
      rows = rows.filter((m) => i18nCurrent(m.cb, m.src) && named.has(m.segment_key));
    }
    const countries = new Map();
    for (const m of rows) {
      if (!m.slug || !m.country) continue;
      const t = countries.get(m.country) || '';
      countries.set(m.country, m.updated_at && m.updated_at > t ? m.updated_at : t);
    }
    if (rows.length) urls.push(urlEntry({ subPath: 'market-maps', locale: loc, changefreq: 'weekly', priority: '0.7', noAlternates: true }));
    for (const [c, lm] of [...countries.entries()].sort()) urls.push(urlEntry({ subPath: `market-maps/${c}`, locale: loc, lastmod: lm ? lm.slice(0, 10) : null, changefreq: 'weekly', priority: '0.6', noAlternates: true }));
    for (const m of rows) {
      if (!m.slug) continue;
      urls.push(urlEntry({ subPath: `market-maps/${m.slug}`, locale: loc, lastmod: m.updated_at ? m.updated_at.slice(0, 10) : null, changefreq: 'monthly', priority: '0.6', noAlternates: true }));
    }
  }
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', urls.join('\n'), '</urlset>'].filter((x) => x !== '').join('\n');
}

// ── Handler ──
export default async function handler(req, res) {
  // Accept GET and HEAD — Vercel's CDN probes and many crawlers issue HEAD
  // before GETting, and 405 on HEAD breaks both. For HEAD we just need to
  // set the right headers; the framework drops the body automatically.
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const url    = new URL(req.url, `https://${req.headers.host || 'kiraresearch.com'}`);
  const locale = url.searchParams.get('locale');

  setXmlHeaders(res);

  try {
    if (url.searchParams.get('type') === 'market-maps') {
      res.status(200).send(await buildMarketMaps(['ja', 'ko', 'zh'].includes(locale) ? locale : 'en'));
      return;
    }
    if (url.searchParams.get('type') === 'market-reports') {
      res.status(200).send(await buildMarketReports(SUPPORTED.has(locale) ? locale : 'en', Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1)));
      return;
    }
    if (!locale) {
      let withMaps = false;
      try { withMaps = mapsOn() && !!(await getConfig('marketmaps.indexing_enabled')); } catch { /* index without it */ }
      const marketReports = await marketReportCount().catch(() => 0);
      res.status(200).send(buildIndex(withMaps, marketReports));
      return;
    }
    if (!SUPPORTED.has(locale)) {
      res.status(404).send('<?xml version="1.0"?><error>unknown_locale</error>');
      return;
    }
    const xml = await buildLocale(locale);
    res.status(200).send(xml);
  } catch (err) {
    console.error('[sitemap] error:', err.message);
    // Sitemap errors should never break the site. Serve an empty urlset so
    // crawlers can at least retry without thinking the sitemap is missing.
    res.status(200).send(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>'
    );
  }
}
