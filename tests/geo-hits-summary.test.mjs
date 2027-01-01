// shapeGeoSummary(): the SQL summary of migration 090 → the shape the admin GEO page reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeGeoSummary } from '../api/_lib/geo-hits-summary.js';

test('bots are grouped by name and kind, summed per day, biggest first', () => {
  const out = shapeGeoSummary({
    bots: [
      { name: 'GPTBot', kind: 'training', day: '2027-01-01', n: '5' },
      { name: 'GPTBot', kind: 'training', day: '2027-01-02', n: 7 },
      { name: 'OAI-SearchBot', kind: 'search', day: '2027-01-01', n: 20 },
      { name: 'GPTBot', kind: 'search', day: '2027-01-01', n: 1 }
    ],
    top_paths: [{ path: '/en/reports/x', total: '9' }],
    referrals: [{ src: 'chatgpt.com', visits: '3' }, { src: 'claude.ai', visits: 0 }]
  });
  assert.deepEqual(out.bots.map(b => [b.name, b.kind, b.total]), [['OAI-SearchBot', 'search', 20], ['GPTBot', 'training', 12], ['GPTBot', 'search', 1]]);
  assert.deepEqual(out.bots[1].days, { '2027-01-01': 5, '2027-01-02': 7 });
  assert.deepEqual(out.top_paths, [{ path: '/en/reports/x', total: 9 }]);
  assert.deepEqual(out.referrals, [{ src: 'chatgpt.com', visits: 3 }, { src: 'claude.ai', visits: 0 }]);
});

test('an empty or missing summary gives empty lists, not an error', () => {
  for (const s of [null, undefined, {}, { bots: [], top_paths: [], referrals: [] }]) {
    assert.deepEqual(shapeGeoSummary(s), { bots: [], top_paths: [], referrals: [] });
  }
});
