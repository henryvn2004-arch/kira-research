// Unit tests: the quiet "paid products" box on key-facts pages (switch on vs off, 4 languages) and the attribution said once. No database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keyFactsOffer } from '../api/_lib/geo-offer.js';
import { offerBox, answerBlock } from '../api/_lib/geo-html.js';
import { listPrice } from '../api/_lib/pricing.js';
import { T } from '../api/_lib/geo-i18n.js';

const REPORT = { slug: 'vietnam-coffee-2026', price: 52, market_map_country: 'vietnam', market_map_segment: 'coffee' };
const MAP = { slug: 'vietnam/coffee', n_companies: 320 };
const sbWith = (rep, map) => async (path) => (path.startsWith('living_reports') ? (rep ? [rep] : []) : (map ? [map] : []));
const cfgWith = (on) => async (k) => !!on[k];
const ON = { 'checkout.single_report_enabled': true, 'checkout.list_enabled': true };

test('keyFactsOffer: switches on -> report price from the row, list price from pricing.js', async () => {
  const o = await keyFactsOffer(['x', REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith(ON) });
  assert.equal(o.report.slug, REPORT.slug);
  assert.equal(o.report.price, 52);
  assert.deepEqual(o.map, { slug: 'vietnam/coffee', n: 320, price: listPrice(320) });
});

test('keyFactsOffer: switches off -> no price anywhere, links stay', async () => {
  const o = await keyFactsOffer([REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith({}) });
  assert.equal(o.report.price, null);
  assert.equal(o.map.price, null);
  assert.equal(o.map.n, 320);
});

test('keyFactsOffer: each switch is read on its own; no map -> no list link; no report -> null', async () => {
  const a = await keyFactsOffer([REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith({ 'checkout.list_enabled': true }) });
  assert.equal(a.report.price, null);
  assert.equal(a.map.price, listPrice(320));
  const b = await keyFactsOffer([REPORT.slug], { sb: sbWith(REPORT, null), getConfig: cfgWith(ON) });
  assert.equal(b.map, null);
  assert.equal(await keyFactsOffer([REPORT.slug], { sb: sbWith(null, null), getConfig: cfgWith(ON) }), null);
  assert.equal(await keyFactsOffer([], { sb: sbWith(REPORT, MAP), getConfig: cfgWith(ON) }), null);
});

test('offerBox: price only with the switch on, in 4 languages; links to product pages, no buy button', async () => {
  const on = await keyFactsOffer([REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith(ON) });
  const off = await keyFactsOffer([REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith({}) });
  for (const loc of ['en', 'ja', 'ko', 'zh']) {
    const h1 = offerBox(on, T[loc], loc);
    assert.ok(h1.includes(`/${loc}/reports/vietnam-coffee-2026`) && h1.includes(`/${loc}/market-maps/vietnam/coffee`), loc);
    assert.ok(h1.includes('$52') && h1.includes(`$${listPrice(320)}`) && h1.includes('320'), loc);
    const h0 = offerBox(off, T[loc], loc);
    assert.ok(!/\$\d/.test(h0), `${loc}: no price while off`);
    assert.ok(h0.includes('320') && h0.includes(`/${loc}/market-maps/vietnam/coffee`), loc);
    assert.ok(!/<button|checkout|buy/i.test(h1 + h0), loc);
  }
  assert.ok(offerBox(off, T.en, 'en').includes('request access'));
  assert.ok(offerBox(off, T.en, 'en').includes('Excel list on request'));
  assert.equal(offerBox(null, T.en, 'en'), '');
});

test('answerBlock: attr:false drops the opener, default keeps it (report pages)', () => {
  const a = { id: 1, question: 'Q', answer_short: 'A', source_kind: 'report', source_ref: { slug: 'r' }, updated_at: '2026-11-01T00:00:00Z', year: 2025, primary_source: 'World Bank' };
  const titles = { reports: new Map(), transcripts: new Map() };
  assert.ok(answerBlock(a, titles, T.en, 'en').includes('According to KIRA Research'));
  const h = answerBlock(a, titles, T.en, 'en', 'h3', { attr: false });
  assert.ok(!h.includes('According') && !h.includes('geo-attr') && h.includes('<p>A</p>'));
  for (const loc of ['en', 'ja', 'ko', 'zh']) assert.ok(T[loc].attrOnce('Nov 2026').includes('KIRA Research'), loc);
});
