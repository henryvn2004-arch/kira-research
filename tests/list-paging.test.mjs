// Paged lists: transcripts API, the plain lists in the HTML of insights and transcripts, country pages. Mocked fetch, no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.SUPABASE_URL = 'https://db.example';
process.env.SUPABASE_SERVICE_KEY = 'k-test';
const N = 1234;   // more than one database answer (1,000 rows)
const MARKETS = ['Vietnam', 'Thailand', 'Japan'];
const rows = Array.from({ length: N }, (_, i) => ({ id: i + 1, slug: `t-${i}`, interview_type: i % 2 ? 'Regulation' : 'Market entry', market: MARKETS[i % 3], industry: i % 5 ? 'Coffee' : 'Zzz', expert_group: 'Distributor', format: 'Modelled interview', published_at: '2026-12-01' }));
globalThis.fetch = async (url) => {
  const u = new URL(String(url)), off = +u.searchParams.get('offset') || 0, n = Math.min(1000, +u.searchParams.get('limit') || 1000);
  const all = u.pathname.endsWith('_translations') ? rows.map((r) => ({ transcript_id: r.id, locale: 'en', title: `Title ${r.id}`, blurb: r.id === 7 ? 'about robusta' : 'b', expert_role: 'Dealer', companies: ['Acme'] })) : rows;
  return new Response(JSON.stringify(all.slice(off, off + n)), { headers: { 'content-range': `0-0/${N}` } });
};
const { default: list } = await import('../api/transcript-list.js');
const get = async (qs) => {
  const out = {};
  const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.body = b; } };
  await list({ method: 'GET', url: '/api/transcript-list?' + qs, headers: {} }, res);
  assert.equal(out.status, 200);
  return out.body;
};

test('transcripts: one page at a time, every item reachable once, past 1,000 rows', async () => {
  const first = await get('locale=en');
  assert.deepEqual([first.items.length, first.total, first.page, first.pages], [20, N, 1, 62]);
  const seen = [];
  for (let p = 1; p <= first.pages; p++) seen.push(...(await get('page=' + p)).items.map((i) => i.slug));
  assert.equal(seen.length, N);
  assert.equal(new Set(seen).size, N);
  assert.equal((await get('page=999')).page, 62);                                  // past the end: the last page
  assert.equal((await get('sort=oldest')).items[0].slug, 't-1233');
  assert.equal((await get('limit=4')).items.length, 4);
});

test('transcripts: a count is what a click on it shows; search covers the whole list', async () => {
  const d = await get('market=Vietnam');
  for (const [type, n] of Object.entries(d.facets.type)) assert.equal((await get(`market=Vietnam&type=${encodeURIComponent(type)}`)).total, n);
  for (const [market, n] of Object.entries(d.facets.market)) assert.equal((await get('market=' + market)).total, n);
  assert.deepEqual((await get('q=ROBUSTA')).items.map((i) => i.slug), ['t-6']);
  const none = await get('q=nothing-here');
  assert.deepEqual([none.total, none.page, none.pages, none.facets.market.Vietnam], [0, 1, 1, 0]);
});

test('plain lists: the same cut as the reader sees, a link to every page, own address', async () => {
  const { listItems, listHtml, countPages, withPageUrls } = await import('../api/_lib/listing.js');
  const asked = [];
  const sb = async (p) => { asked.push(p); return []; };
  await listItems(sb, 'insights', 'en', 1); await listItems(sb, 'insights', 'en', 3); await listItems(sb, 'transcripts', 'en', 2);
  assert.deepEqual(asked.map((p) => /limit=\d+&offset=\d+/.exec(p)[0]), ['limit=25&offset=0', 'limit=24&offset=49', 'limit=20&offset=20']);
  for (const [n, pages] of [[0, 1], [25, 1], [26, 2], [49, 2], [50, 3], [689, 29]]) assert.equal(await countPages(async () => n, 'insights'), pages);
  const js = readFileSync('public/js/insights.js', 'utf8');
  assert.match(js, /PAGE = 24, FIRST = 25;/);   // api/_lib/listing.js cuts the same way
  const h = listHtml('insights', 'ja', [{ slug: 'a', title: 'A' }], { page: 2, pages: 3 });
  assert.ok(h.includes('<a href="/ja/insights/">1</a> <b>2</b> <a href="/ja/insights/?page=3">3</a>'));
  for (const loc of ['en', 'ja', 'ko', 'zh', 'tw']) {
    const page = withPageUrls(readFileSync(`public/${loc}/insights/_list.html`, 'utf8'), 'insights', 2);
    assert.ok(page.includes(`<link rel="canonical" href="https://kiraresearch.com/${loc}/insights/?page=2"`));
    assert.equal((page.match(/hreflang="[^"]+" href="[^"]+\?page=2"/g) || []).length, 6);
  }
});

test('a name inside or=(...) survives &, commas, brackets and quotes', async () => {
  const { orEq } = await import('../api/_lib/paged.js');
  const u = new URL(`https://x/insights?or=(${[orEq('country', 'Vietnam'), orEq('industry', 'Food, "fresh" & (frozen)')].join(',')})&status=eq.published`);
  assert.equal(u.searchParams.get('or'), '(country.eq."Vietnam",industry.eq."Food, \\"fresh\\" & (frozen)")');
  assert.equal(u.searchParams.get('status'), 'eq.published');
  for (const f of ['api/library-report.js', 'api/insight.js']) assert.doesNotMatch(readFileSync(f, 'utf8'), /(country|industry)\.eq\.\$\{/);
});

test('smoke tests against the live site: wait until a call of the last minute drops out', async () => {
  const { waitFor } = await import('./paced.js');
  const calls = [1000, 2000, 3000];
  assert.equal(waitFor(calls, 4, 4000), 0);
  assert.equal(waitFor(calls, 3, 4000), 1000 + 60_000 - 4000 + 250);
  assert.equal(waitFor(calls, 1, 4000), 3000 + 60_000 - 4000 + 250);
  assert.equal(waitFor(calls, 1, 64_000), 0);
});
