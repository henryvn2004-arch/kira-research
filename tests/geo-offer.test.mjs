// Unit tests: the quiet "paid products" box on key-facts pages (switch on vs off, 4 languages) and the attribution said once. No database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keyFactsOffer } from '../api/_lib/geo-offer.js';
import { offerBox, answerBlock } from '../api/_lib/geo-html.js';
import { T } from '../api/_lib/geo-i18n.js';

const REPORT = { slug: 'vietnam-coffee-2026', price: 52, market_map_country: 'vietnam', market_map_segment: 'coffee' };
const MAP = { slug: 'vietnam/coffee', n_companies: 320 };
const sbWith = (rep, map) => async (path) => (path.startsWith('living_reports') ? (rep ? [rep] : []) : (map ? [map] : []));
const cfgWith = (on) => async (k) => !!on[k];
const ON = { 'checkout.single_report_enabled': true, 'checkout.list_enabled': true };

test('keyFactsOffer: switches on -> report price from the row; no market-map list offer any more', async () => {
  const o = await keyFactsOffer(['x', REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith(ON) });
  assert.equal(o.report.slug, REPORT.slug);
  assert.equal(o.report.price, 52);
  assert.equal(o.map, null);
});

test('keyFactsOffer: switches off -> no price, link stays, still no list offer', async () => {
  const o = await keyFactsOffer([REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith({}) });
  assert.equal(o.report.price, null);
  assert.equal(o.map, null);
});

test('keyFactsOffer: no report -> null; no slug -> null', async () => {
  assert.equal(await keyFactsOffer([REPORT.slug], { sb: sbWith(null, null), getConfig: cfgWith(ON) }), null);
  assert.equal(await keyFactsOffer([], { sb: sbWith(REPORT, MAP), getConfig: cfgWith(ON) }), null);
});

test('offerBox: report link only, price only with the switch on, 4 languages, no list wording', async () => {
  const on = await keyFactsOffer([REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith(ON) });
  const off = await keyFactsOffer([REPORT.slug], { sb: sbWith(REPORT, MAP), getConfig: cfgWith({}) });
  for (const loc of ['en', 'ja', 'ko', 'zh']) {
    const h1 = offerBox(on, T[loc], loc);
    assert.ok(h1.includes(`/${loc}/reports/vietnam-coffee-2026`) && h1.includes('$52'), loc);
    assert.ok(!h1.includes('market-maps'), loc);
    const h0 = offerBox(off, T[loc], loc);
    assert.ok(!/\$\d/.test(h0), `${loc}: no price while off`);
    assert.ok(!/<button|checkout|buy|excel/i.test(h1 + h0), loc);
  }
  assert.ok(offerBox(off, T.en, 'en').includes('request access'));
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
