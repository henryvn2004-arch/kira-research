// ============================================================
// KIRA RESEARCH — api/library-list.js
// Public list endpoint for the library page, the home page, the insights page and the MCP server.
// One database call (library_search(), migration 093) answers everything: the page of items, the total and every
// sidebar count, for 30,000+ reports in five languages.
//
//   GET /api/library-list?
//       locale=en
//       &q=coffee vietnam | VN-FSV  (optional; words in any order and language, small typos allowed, or a report-code prefix)
//       &country=vietnam            (lowercase, optional)
//       &industry=coffee            (lowercase, optional; the exact product, industry or brand, set by the suggestion box and by links)
//       &sector=finance             (optional; one of the 12 groups in _lib/sectors.js)
//       &analysis=market_assessment (optional; report type: one of the five market report types or a tax_competencies.key)
//       &price=u20|20-39|40-59|60   (optional; price band in USD)
//       &size=u50|50-99|100-499|500 (optional; companies in the Excel file, market reports only)
//       &year=2026 &stage=XPL|ENT|XPN &type=D|S   (optional)
//       &product=report|market|interview|any      (optional; "any" = industry reports + market reports)
//       &with=interviews            (optional; the library page: without `product` the list then holds industry reports, market
//                                    reports and interviews. Without it the list is the industry reports only: home, insights)
//       &status=published|soon|all  (default published. "soon" / "all" add the coming-soon topics of the production queue after
//                                    the published items. Any explicit status also returns facets.totalSoon)
//       &sections=8                 (optional; the best 8 of EACH kind instead of one page: the library's "All" view)
//       &sort=match|recent|oldest|price-asc|price-desc  (default: match with q, else recent)
//       &limit=24&offset=0
//
// Returns { items, total, publishedTotal, facets, nearest, fixed, limit, offset, locale }. Every facet group is counted with all the
// OTHER filters applied. nearest = close items when fewer than 4 match; fixed = { typed: used } for corrected words.
// ============================================================

import { kindOf } from './_lib/report-kind.js';
import { coverUrls } from './_lib/cover.js';
import { cardText } from './_lib/lede.js';
import { SECTORS, sectorOf } from './_lib/sectors.js';
import { plannedOf } from './_lib/planned.js';
import { industryLabel, industryTextLabel } from './_lib/industry-i18n.js';
import { rpc } from './_lib/library-db.js';
import { tw } from './_lib/tw.js';

const SUPPORTED = new Set(['en', 'ja', 'ko', 'zh', 'tw']);
const SORTS  = new Set(['match', 'recent', 'oldest', 'price-asc', 'price-desc']);
const PRICES = new Set(['u20', '20-39', '40-59', '60']);
const SIZES  = new Set(['u50', '50-99', '100-499', '500']);
const KINDS  = { report: ['report'], market: ['market'], interview: ['interview'], any: ['report', 'market'] };

const pick = (s, allowed) => (allowed.has(s) ? s : '');
const clean = (s) => (typeof s === 'string' ? s.trim().toLowerCase().slice(0, 80) : '');
function int(s, def, max) {
  const n = parseInt(s, 10);
  return isNaN(n) || n < 0 ? def : Math.min(n, max);
}

/** A row of library_cards() as the JSON the pages read. */
function toItem(r, locale) {
  // Industry reports and interviews have no Traditional Chinese edition: the Simplified text is converted.
  const text = (s) => (s && locale === 'tw' && r.locale === 'zh' ? tw(s) : s);
  const label = (r.kind === 'market' && r.industry_label) || (r.kind === 'interview' ? industryTextLabel : industryLabel)(r.industry, locale) || r.industry_label || undefined;
  const hook = r.kind === 'soon' ? r.signals && r.signals.hook : r.hook;
  return {
    kind: r.kind, score: r.score || undefined,
    code: r.code || null, slug: r.slug, country: r.country || null, industry: r.industry || null, industryLabel: label,
    sector: r.kind === 'soon' ? r.sector || null : sectorOf(r.industry_code),
    year: r.year || (r.kind === 'interview' && r.published_at ? Number(r.published_at.slice(0, 4)) : null),
    pages: r.pages || null, price: r.price ?? null, companies: r.kind === 'market' ? r.companies ?? null : undefined,
    stage: r.stage || null, analysis: r.rtype || null,
    type: r.kind === 'soon' ? 'D' : r.kind === 'interview' ? null : kindOf(r.pages, r.report_type),
    superseded_by: r.superseded_by || null, published_at: r.published_at || null,
    cover: coverUrls(r, r.locale || 'en', locale), thumb: r.thumb || undefined,
    title: text(r.title) || null,
    hook: typeof hook === 'string' && hook ? text(hook).slice(0, 160) : null,
    excerpt: r.kind === 'interview' ? text(r.blurb) || null : text(cardText(r.lede, 240)),
    locale: r.kind === 'soon' ? null : r.locale || null, hasTranslation: !!r.locale,
    soon: r.kind === 'soon' || undefined, interview: r.kind === 'interview' || undefined, planned: r.kind === 'soon' ? !!plannedOf(r.signals) : undefined
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET')     { res.status(405).json({ error: 'method_not_allowed' }); return; }

  const g = new URL(req.url, `https://${req.headers.host || 'x'}`).searchParams;
  const locale = pick(g.get('locale'), SUPPORTED) || 'en';
  const status = pick(clean(g.get('status')), new Set(['soon', 'all'])) || 'published';
  const product = Object.hasOwn(KINDS, clean(g.get('product'))) ? clean(g.get('product')) : '';
  const sector = Object.hasOwn(SECTORS, clean(g.get('sector'))) ? clean(g.get('sector')) : '';
  const base = product ? KINDS[product] : g.get('with') === 'interviews' ? ['report', 'market', 'interview'] : ['report'];
  const kinds = status === 'soon' ? ['soon'] : status === 'all' && (!product || product === 'report') ? [...base, 'soon'] : base;
  const limit = int(g.get('limit'), 24, 96), offset = int(g.get('offset'), 0, 100000), sections = int(g.get('sections'), 0, 24);
  const analysis = clean(g.get('analysis')), year = g.get('year') || '', industry = clean(g.get('industry'));

  try {
    const d = await rpc('library_search', { p: {
      q: (g.get('q') || '').trim().slice(0, 80), kinds, locale, limit, offset, ...(sections ? { sections } : {}), ...(SORTS.has(g.get('sort')) ? { sort: g.get('sort') } : {}),
      country: clean(g.get('country')), industry, sector,
      rtype: /^[a-z_]{2,40}$/.test(analysis) ? analysis : '', year: /^\d{4}$/.test(year) ? year : '',
      price: pick(g.get('price'), PRICES), size: pick(g.get('size'), SIZES),
      stage: pick((g.get('stage') || '').toUpperCase(), new Set(['XPL', 'ENT', 'XPN'])), pages: pick((g.get('type') || '').toUpperCase(), new Set(['D', 'S']))
    } });
    const f = d.facets || {}, n = f.kinds || {}, soon = n.soon || 0;
    const facets = {
      countries: f.countries || {}, sectors: f.sectors || {}, analyses: f.analyses || {}, years: f.years || {}, stages: f.stages || {}, prices: f.prices || {}, sizes: f.sizes || {},
      products: { report: n.report || 0, market: n.market || 0, interview: n.interview || 0 },   // each kind under the same filters, for the tabs
      totalPublished: base.reduce((s, k) => s + (n[k] || 0), 0)
    };
    if (g.has('status')) facets.totalSoon = soon;
    // The name of the chosen product in the reader's language, for the filter chip; values stay English.
    if (industry) facets.industryLabels = { [industry]: industryLabel(industry, locale) || d.industry_label || undefined };
    const cards = (list) => (list || []).map((r) => toItem(r, locale));
    res.status(200).json({ items: cards(d.items), total: d.total, publishedTotal: kinds.includes('soon') ? d.total - soon : d.total, nearest: cards(d.nearest), fixed: d.fixed || {}, limit, offset, facets, locale });
  } catch (err) {
    console.error('[library-list] error:', err.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'server_error' });
  }
}
