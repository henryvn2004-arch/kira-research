// What /api/library-list asks the database for, and the market report sitemaps. Mocked fetch, no database.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://db.example';
process.env.SUPABASE_SERVICE_KEY = 'k-test';
let asked = null, indexing = false; const TOTAL = 12345;
const j = (body, headers = {}) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', ...headers } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.includes('/rpc/library_search')) { asked = JSON.parse(init.body).p; return j({ total: 0, items: [], nearest: [], fixed: {}, facets: { kinds: { report: 2, soon: 3 } } }); }
  if (url.includes('/rpc/library_suggest')) return j([]);
  if (url.includes('/app_config')) return j(indexing ? [{ key: 'marketreports.indexing_enabled', value: true }] : []);
  if (url.includes('/living_reports?') && url.includes('report_type=eq.M')) {
    const u = new URL(url), from = +u.searchParams.get('offset') || 0, n = Math.max(0, Math.min(+u.searchParams.get('limit'), TOTAL - from));
    return j(Array.from({ length: n }, (_, i) => ({ slug: `vietnam-product-${from + i}-market-structure-2027`, updated_at: '2027-01-02T00:00:00Z', report_translations: [{ status: 'published' }] })), { 'content-range': `0-0/${TOTAL}` });
  }
  return j([]);
};
const call = async (handler, url) => {
  const out = { status: 200, headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; }, send(b) { out.body = b; return res; }, end(b) { out.body = b; return res; } };
  await handler({ method: 'GET', url, headers: {}, query: Object.fromEntries(new URL(url, 'https://x').searchParams) }, res);
  return out;
};
const { default: list } = await import('../api/library-list.js');
const { invalidateConfig } = await import('../api/_lib/config.js');
const { default: sitemap } = await import('../api/sitemap.js');

test('library-list: published industry reports by default; other kinds only when asked', async () => {
  const d = (await call(list, '/api/library-list?limit=4')).body;
  assert.deepEqual(asked.kinds, ['report']);
  assert.equal(d.facets.totalSoon, undefined);
  await call(list, '/api/library-list?status=published&product=any');
  assert.deepEqual([...asked.kinds].sort(), ['market', 'report']);
  await call(list, '/api/library-list?status=all&with=interviews');
  assert.deepEqual([...asked.kinds].sort(), ['interview', 'market', 'report', 'soon']);
  await call(list, '/api/library-list?status=soon');
  assert.deepEqual(asked.kinds, ['soon']);
  await call(list, '/api/library-list?q=coffee%20vietnam&country=Vietnam&price=u20&size=500&product=market&analysis=market_structure&offset=20000');
  assert.equal(asked.q, 'coffee vietnam'); assert.equal(asked.country, 'vietnam'); assert.equal(asked.price, 'u20'); assert.equal(asked.size, '500'); assert.equal(asked.rtype, 'market_structure'); assert.equal(asked.offset, 20000);
});
test('market report sitemaps: nothing while indexing is off, files of 5,000 pages under 4.5 MB when on', async () => {
  assert.doesNotMatch((await call(sitemap, '/api/sitemap')).body, /market-reports/);
  assert.doesNotMatch((await call(sitemap, '/api/sitemap?type=market-reports&locale=en&page=1')).body, /<url>/);
  indexing = true;
  invalidateConfig();
  const idx = (await call(sitemap, '/api/sitemap')).body;
  assert.equal((idx.match(/type=market-reports&amp;locale=en&amp;page=/g) || []).length, 3);
  const urls = new Set();
  for (const p of [1, 2, 3]) { const x = (await call(sitemap, `/api/sitemap?type=market-reports&locale=ja&page=${p}`)).body; assert.ok(x.length < 4.4e6); for (const m of x.matchAll(/<loc>([^<]+)/g)) urls.add(m[1]); }
  assert.equal(urls.size, TOTAL);
});
