// Market-map ranked lists: a merged label (two spellings of one country / certification) is a lower bound and is printed as such. Run: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import { titles } from '../api/_lib/market-map/render.js';

const S = (over = {}) => ({
  country: 'Australia', segment: 'Test', meta: { kind: 'goods', axis: 'stage', mekko: null },
  findings: { top_stage: { stage: 'Importer / exporter', pct: 40 }, top_sub: { name: 'x', pct: 10 }, small_pct: 50, large_pct: 10 },
  stages: [], tiers_by_stage: [], brands: [], channels: [], certifications: [], origins: [], ...over,
});

test('origin title states a lower bound for a merged entry and an exact count otherwise', () => {
  assert.match(titles(S({ origins: [{ name: 'Germany', n: 12, lb: true }] })).origins, /Germany is the most-cited sourcing origin \(at least 12 companies\)/);
  assert.match(titles(S({ origins: [{ name: 'Germany', n: 12 }] })).origins, /\(12 companies\)/);
});

test('certification and channel titles follow the same rule', () => {
  assert.match(titles(S({ certifications: [{ name: 'ISO 9001', n: 30, lb: true }] })).certs, /\(at least 30 companies\)/);
  assert.match(titles(S({ channels: [{ name: 'online', n: 9 }] })).channels, /\(9 companies\)/);
});

test('"largest" never names a leftover bucket such as "Other service types" (QC 2026-12-16)', () => {
  const st = [{ stage: 'Dental', n: 63, pct: 24 }, { stage: 'Dental implant', n: 34, pct: 13 }, { stage: 'Other service types', n: 136, pct: 52 }];
  const s = S({ companies: 260, findings: { top_stage: { stage: 'Other service types', pct: 52 }, small_pct: 19, large_pct: 49 }, stages: st });
  const t = titles(s).marimekko;
  assert.match(t, /^Dental is the largest/);
  assert.ok(!/other/i.test(t));
  // only leftovers: keep the stored finding
  assert.match(titles(S({ findings: { top_stage: { stage: 'Other', pct: 90 }, small_pct: 1, large_pct: 1 }, stages: [{ stage: 'Other', n: 9, pct: 90 }] })).marimekko, /^Other is the largest/);
  // ja/ko/zh use the same pick
  for (const l of ['ja', 'ko', 'zh']) assert.ok(!/Other service/.test(titles(s, l).marimekko));
});
