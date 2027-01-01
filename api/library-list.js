// ============================================================
// KIRA RESEARCH — api/library-list.js
// Public list endpoint for the library page.
//
//   GET /api/library-list?
//       locale=en
//       &country=vietnam            (lowercase, optional)
//       &industry=fintech           (lowercase, optional)
//       &sector=finance             (optional; one of the 12 groups in _lib/sectors.js)
//       &year=2026                  (optional)
//       &stage=XPL|ENT|XPN          (optional; investor stage — explore / enter / expand)
//       &analysis=market_assessment (optional; analysis type = tax_competencies.key, migration 056)
//       &type=D|S                   (optional; report type — deep report / snapshot)
//       &with=interviews            (optional; the library page: expert transcripts join the published list,
//                                    merged by the same sort; see api/_lib/interviews.js. Adds facets.products)
//       &product=report|interview   (optional, with=interviews only; product type)
//       &q=VN-FSV | coffee chain    (optional; report-code prefix, or text in
//                                    slug / segment / industry — see
//                                    skills/kira-research-report/docs/naming_convention.md)
//       &sort=recent|oldest|price-asc|price-desc  (default: recent)
//       &limit=24&offset=0
//       &status=published|soon|all  (default: published — the insights page relies on that.
//                                    "soon" / "all" add the coming-soon topics of the production queue after the published
//                                    reports, shaped like reports with soon: true; see api/_lib/soon.js. soon rows honour country,
//                                    sector, year, stage, industry and q; type=S has none. Any explicit status also returns
//                                    facets.totalSoon. Facet counts follow the current filters (each group counts with every other
//                                    filter applied) and cover the kinds the status shows, so status=published counts published only;
//                                    totalPublished / totalSoon always give both kinds for the status group.)
//
// Returns { items: [...], total, facets } where each item carries enough
// data to render a report-card (slug, title, country, industry, year, price,
// preview excerpt). facets are { countries: {code: count, ...}, industries: {...} }
// for the sidebar filter counts (plus years, stages, types).
// ============================================================

import { kindOf, SNAPSHOT_MAX_PAGES, NOT_MARKET } from './_lib/report-kind.js';
import { coverUrls } from './_lib/cover.js';
import { cardText } from './_lib/lede.js';
import { SECTORS, sectorOf } from './_lib/sectors.js';
import { soonRows, soonFacets } from './_lib/soon.js';
import { interviewRows, filterInterviews, COMPARE } from './_lib/interviews.js';
import { industryLabel, industryTextLabel } from './_lib/industry-i18n.js';

const SUPABASE_URL         = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

async function sb(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { signal: AbortSignal.timeout(8000),
    headers: {
      'apikey':        SUPABASE_SERVICE_KEY,
      'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
      'Content-Type':  'application/json',
      'Prefer':        'count=exact'
    }
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  const data = await res.json();
  // Content-Range header: "0-23/128" — pull the total.
  const range = res.headers.get('content-range') || '';
  const total = parseInt(range.split('/')[1], 10) || data.length || 0;
  return { rows: data, total };
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
}

const SUPPORTED = new Set(['en', 'ja', 'ko', 'zh', 'tw']);
const SORTS = {
  'recent':     'published_at.desc.nullslast',
  'oldest':     'published_at.asc.nullslast',
  'price-asc':  'price.asc',
  'price-desc': 'price.desc'
};

// Whitelists for the S5 library filters (living_reports.stage / report_type,
// constrained the same way in migration 041). Case-insensitive input.
const STAGES = new Set(['XPL', 'ENT', 'XPN']);
const TYPES  = new Set(['D', 'S']);
const ANALYSIS_RE = /^[a-z_]{2,40}$/;   // tax_competencies.key
function upperPick(s, allowed) {
  const v = typeof s === 'string' ? s.trim().toUpperCase() : '';
  return allowed.has(v) ? v : '';
}

function clean(s) { return typeof s === 'string' ? s.trim().toLowerCase() : ''; }
function int(s, def, max) {
  const n = parseInt(s, 10);
  if (isNaN(n) || n < 0) return def;
  return Math.min(n, max);
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET')     { res.status(405).json({ error: 'method_not_allowed' }); return; }

  const url      = new URL(req.url, `https://${req.headers.host || 'x'}`);
  const locale   = SUPPORTED.has(url.searchParams.get('locale')) ? url.searchParams.get('locale') : 'en';
  const country  = clean(url.searchParams.get('country'));
  const industry = clean(url.searchParams.get('industry'));
  const sectorIn = clean(url.searchParams.get('sector'));
  const sector   = Object.prototype.hasOwnProperty.call(SECTORS, sectorIn) ? sectorIn : '';
  const year     = url.searchParams.get('year');
  const stage    = upperPick(url.searchParams.get('stage'), STAGES);
  const type     = upperPick(url.searchParams.get('type'),  TYPES);
  const analysisIn = clean(url.searchParams.get('analysis'));
  const analysis = ANALYSIS_RE.test(analysisIn) ? analysisIn : '';
  const q        = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const sortKey  = Object.prototype.hasOwnProperty.call(SORTS, url.searchParams.get('sort')) ? url.searchParams.get('sort') : 'recent';
  const sort     = SORTS[sortKey];
  const withInterviews = url.searchParams.get('with') === 'interviews';
  const productIn = clean(url.searchParams.get('product'));
  const product  = withInterviews && ['report', 'interview', 'market'].includes(productIn) ? productIn : '';
  const market   = product === 'market';   // market reports (report_type M) are a list of their own: thousands of rows would bury the others
  const limit    = int(url.searchParams.get('limit'),  24, 96);
  const offset   = int(url.searchParams.get('offset'),  0, 9600);
  const statusIn = clean(url.searchParams.get('status'));
  const status   = statusIn === 'all' || statusIn === 'soon' ? statusIn : 'published';
  const withSoon = url.searchParams.has('status');   // an explicit status asks for the library's merged sidebar counts

  try {
    // ── 1) Base query against living_reports (status=published) ──
    const where = ['status=eq.published', market ? 'report_type=eq.M' : NOT_MARKET];
    if (country)  where.push(`country=ilike.${encodeURIComponent(country)}`);
    if (industry) where.push(`industry=ilike.${encodeURIComponent(industry)}`);
    if (sector)   where.push(`industry_code=in.(${SECTORS[sector].join(',')})`);
    if (year && /^\d{4}$/.test(year)) where.push(`year=eq.${year}`);
    if (stage) where.push(`stage=eq.${stage}`);
    if (analysis) where.push(`analysis=eq.${analysis}`);
    if (type)  where.push(type === 'S' ? `pages=lte.${SNAPSHOT_MAX_PAGES}` : `pages=gt.${SNAPSHOT_MAX_PAGES}`);   // kind from page count (report-kind.js)
    let qCond = '';   // the text-search clause, reused for the sidebar counts so they follow the query
    if (q) {
      // Code prefix (VN, VN-FSV, VN-FSV-ENT-D26-01) or text in slug / segment /
      // industry / country. Characters PostgREST treats as syntax are dropped.
      const term = q.replace(/[^\p{L}\p{N} &-]/gu, ' ').trim();
      const ors = [];
      if (/^[A-Za-z]{2}(-[A-Za-z0-9]{1,4})*-?$/.test(q)) ors.push(`code.like.${encodeURIComponent(q.toUpperCase())}*`);
      if (term) {
        const t = encodeURIComponent(`*${term}*`);
        const ts = encodeURIComponent(`*${term.replace(/[ &]+/g, '-')}*`);   // slugs use hyphens
        ors.push(`slug.ilike.${ts}`, `segment.ilike.${t}`, `industry.ilike.${t}`, `country.ilike.${t}`);
      }
      if (ors.length) { qCond = `or=(${ors.join(',')})`; where.push(qCond); }
    }

    // Interviews in the list: both kinds share one sort, so read reports from the top and cut the page after merging.
    const yearSel = /^\d{4}$/.test(year || '') ? year : '';
    const allInterviews = withInterviews ? await interviewRows(locale) : [];
    const interviews = status !== 'soon' && product !== 'report' && !market
      ? filterInterviews(allInterviews, { country, industry, sector, year: yearSel, stage, analysis, type, q }) : [];
    const mixed = interviews.length > 0;
    const skipReports = product === 'interview';

    const baseQs =
      where.join('&') +
      `&order=${sort}` +
      `&limit=${mixed ? offset + limit : limit}` +
      `&offset=${mixed ? 0 : offset}` +
      `&select=id,code,slug,country,industry,industry_code,year,pages,price,stage,analysis,report_type,superseded_by,published_at,cover_url,cover_thumb_url`;

    // PostgREST answers 416 when the offset is past the last row, which happens when the page lies
    // wholly in the coming-soon part of the list: count first and skip the query then.
    let reports = [], total = 0;
    if (status !== 'soon' && !skipReports) {
      if (offset > 0 && !mixed) total = (await sb(`living_reports?${where.join('&')}&select=id&limit=1`)).total;
      if (mixed || offset === 0 || offset < total) ({ rows: reports, total } = await sb(`living_reports?${baseQs}`));
    }

    // ── 2) Fetch matching translations in a single in() query ───
    const ids = reports.map(r => r.id);
    let translations = [];
    if (ids.length) {
      const idList = encodeURIComponent(`(${ids.join(',')})`);
      const tQs =
        `report_id=in.${idList}` +
        `&status=eq.published` +
        `&locale=in.(${locale},en)` +     // request locale + EN fallback
        `&select=report_id,locale,title,preview`;
      const { rows } = await sb(`report_translations?${tQs}`);
      translations = rows;
    }

    // Reduce to one translation per report_id, preferring requested locale.
    const byId = new Map();
    translations.forEach(t => {
      const cur = byId.get(t.report_id);
      // Requested locale wins; otherwise first hit (likely EN) stays.
      if (!cur || (t.locale === locale && cur.locale !== locale)) {
        byId.set(t.report_id, t);
      }
    });

    // Newer report for each superseded row (one query)
    const supIds = [...new Set(reports.map(r => r.superseded_by).filter(Boolean))];
    const supSlug = new Map();
    if (supIds.length) {
      const { rows } = await sb(`living_reports?id=in.${encodeURIComponent(`(${supIds.join(',')})`)}&status=eq.published&select=id,slug`);
      rows.forEach(x => supSlug.set(x.id, x.slug));
    }

    // ── 3) Stitch results ──────────────────────────────────────
    const items = reports.map(r => {
      const t = byId.get(r.id) || null;
      const lede = t && t.preview && typeof t.preview === 'object' ? t.preview.lede : null;
      const hook = t && t.preview && typeof t.preview === 'object' && t.preview.hook ? String(t.preview.hook).slice(0, 160) : null;
      return {
        code:     r.code || null,
        slug:     r.slug,
        country:  r.country,
        industry: r.industry,
        sector:   sectorOf(r.industry_code),
        year:     r.year,
        pages:    r.pages,
        price:    r.price,
        stage:    r.stage || null,
        analysis: r.analysis || null,
        type:     kindOf(r.pages, r.report_type),
        superseded_by: supSlug.get(r.superseded_by) || null,
        published_at: r.published_at || null,
        cover:    coverUrls(r, t ? t.locale : 'en'),
        title:    (t && t.title) || null,
        hook:     hook,
        industryLabel: (t && t.preview && t.preview.industry_label) || undefined,   // market reports carry their own translated name
        excerpt:  cardText(lede, 240),
        locale:   t ? t.locale : null,
        hasTranslation: !!t
      };
    });

    if (mixed) {
      const merged = items.concat(interviews).sort(COMPARE[sortKey]).slice(offset, offset + limit);
      items.length = 0; items.push(...merged);
      total += interviews.length;
    }

    // ── 3b) Coming-soon topics fill the rest of the page, after every published report ──
    let soonTotal = 0;
    if (status !== 'published' && !skipReports && !market) {
      const pubTotal = status === 'all' ? total : 0;
      const room = limit - items.length;   // free places on this page after the published rows
      const soon = await soonRows({
        country, industry, sector, stage, analysis, type, q, year: /^\d{4}$/.test(year || '') ? year : '',
        offset: Math.max(0, offset - pubTotal), limit: Math.max(room, 1)   // limit 1 = only the count is needed
      });
      soonTotal = soon.total;
      if (room > 0) items.push(...soon.rows.slice(0, room));
    }

    // ── 4) Facets (counts for sidebar) ─────────────────────────
    // Standard faceting: each group is counted with every OTHER active filter applied, so the numbers follow the
    // current selection. Rows are read once (published narrowed by the text search only, plus the cached queue) and counted here.
    const facetQs = `living_reports?status=eq.published&${market ? 'report_type=eq.M' : NOT_MARKET}${qCond ? '&' + qCond : ''}&select=country,industry,industry_code,year,stage,analysis,report_type,pages&limit=1000`;
    const { rows: pub, total: pubAll } = await sb(facetQs + '&order=id&offset=0');
    for (let at = 1000; at < pubAll; at += 1000) pub.push(...(await sb(`${facetQs}&order=id&offset=${at}`)).rows);
    const pubRows = pub.map(r => ({
      country: (r.country || '').toLowerCase(), industry: (r.industry || '').toLowerCase(), sector: sectorOf(r.industry_code) || '',
      year: r.year ? String(r.year) : '', stage: r.stage || '', analysis: r.analysis || '', type: kindOf(r.pages, r.report_type) || '', product: market ? 'market' : 'report'
    }));
    const soonAll = withSoon ? await soonFacets(q) : [];
    const interviewFacets = status === 'soon' ? [] : filterInterviews(allInterviews, { q }).map(r => ({
      country: String(r.country || '').toLowerCase(), industry: String(r.industry || '').toLowerCase(), sector: '',
      year: r.year ? String(r.year) : '', stage: '', analysis: '', type: '', product: 'interview'
    }));
    const sel = { country, industry, sector, year: yearSel, stage, analysis, type, product };
    const fits = (r, soon, skip) => Object.keys(sel).every(k => {
      if (k === skip || !sel[k]) return true;
      if (k === 'product') return (r.product || 'report') === sel.product;
      if (k === 'industry') return soon ? r.industry.includes(sel.industry) : r.industry === sel.industry;   // same matching as the lists
      return r[k] === sel[k];
    });
    const inPub = status !== 'soon', inSoon = status !== 'published' && !market;
    const facets = { countries: {}, industries: {}, sectors: {}, years: {}, stages: {}, analyses: {}, types: {} };
    const GROUP_OF = { country: 'countries', industry: 'industries', sector: 'sectors', year: 'years', stage: 'stages', analysis: 'analyses', type: 'types' };
    Object.entries(GROUP_OF).forEach(([k, g]) => {
      const out = facets[g], bump = r => { if (r[k]) out[r[k]] = (out[r[k]] || 0) + 1; };
      if (inPub) pubRows.forEach(r => { if (fits(r, false, k)) bump(r); });
      if (inSoon) soonAll.forEach(r => { if (fits(r, true, k)) bump(r); });
      interviewFacets.forEach(r => { if (fits(r, false, k)) bump(r); });
    });
    if (withInterviews) {
      const reportRows = (inPub ? pubRows.filter(r => fits(r, false, 'product')).length : 0) + (inSoon ? soonAll.filter(r => fits(r, true, 'product')).length : 0);
      // the other kinds are counted with the same filters, so the reader can switch between them
      const same = where.filter(w => !w.includes('report_type'));
      const countOf = async cond => (await sb(`living_reports?${[...same, cond].join('&')}&select=id&limit=1`)).total;
      facets.products = { report: market ? await countOf(NOT_MARKET) : reportRows, market: market ? reportRows : await countOf('report_type=eq.M'), interview: interviewFacets.filter(r => fits(r, false, 'product')).length };
    }
    // The status group shows both kinds under the other filters.
    facets.totalPublished = pubRows.filter(r => fits(r, false, '')).length +
      filterInterviews(allInterviews, { q }).map(r => ({ country: String(r.country || '').toLowerCase(), industry: String(r.industry || '').toLowerCase(), year: r.year ? String(r.year) : '', sector: '', stage: '', analysis: '', type: '', product: 'interview' })).filter(r => fits(r, false, '')).length;
    if (withSoon && !market) facets.totalSoon = soonAll.filter(r => fits(r, true, '')).length;

    // Translated industry names (JA/KO/ZH) for the rows and the industry filter chip; values stay English.
    items.forEach(it => { const l = (it.interview ? industryTextLabel : industryLabel)(it.industry, locale); if (l) it.industryLabel = l; });
    facets.industryLabels = Object.fromEntries(Object.keys(facets.industries).map(k => [k, industryLabel(k, locale)]).filter(([, l]) => l));

    res.status(200).json({ items, total: total + soonTotal, publishedTotal: total, limit, offset, facets, locale });
  } catch (err) {
    console.error('[library-list] error:', err.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'server_error' });
  }
}
