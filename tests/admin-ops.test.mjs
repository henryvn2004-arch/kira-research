import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SUPABASE_URL = 'http://x'; process.env.SUPABASE_SERVICE_KEY = 'k';
const { trafficLight, tally, localeCoverage, hoursSince } = await import('../api/admin-ops.js');

test('trafficLight thresholds', () => {
  assert.equal(trafficLight(null, 26), 'red');
  assert.equal(trafficLight(10, 26), 'green');
  assert.equal(trafficLight(24, 26), 'amber');
  assert.equal(trafficLight(30, 26), 'red');
});
test('tally groups by key', () => {
  assert.deepEqual(tally([{ s: 'a' }, { s: 'a' }, { s: null }], 's'), { a: 2, none: 1 });
});
test('localeCoverage finds missing languages', () => {
  const c = localeCoverage([{ id: 1, slug: 'a' }, { id: 2, slug: 'b' }],
    [{ id: 1, locale: 'en' }, { id: 1, locale: 'ja' }, { id: 2, locale: 'en' }], ['en', 'ja']);
  assert.equal(c.complete, 1);
  assert.deepEqual(c.missing, [{ slug: 'b', missing: ['ja'] }]);
});
test('hoursSince null', () => assert.equal(hoursSince(null), null));
