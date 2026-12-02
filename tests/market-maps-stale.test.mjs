// The market-map index survives a database outage: stale copy served, database left alone for 30 s, 503 only with no copy at all.
// Mocked fetchRange and clock, no database. Run: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import * as hub from '../api/_lib/market-map/hub.js';

const ROW = { slug: 'vietnam-coffee', country: 'vietnam', segment_key: 'coffee', title: 'Coffee', l2_family: 'Food', n_companies: 120, indexable: true, built_at: '2026-11-01' };
let calls = 0, down = false, now = 1_000_000;
const realNow = Date.now;
Date.now = () => now;
const fetchRange = async () => { calls++; if (down) throw new Error('supabase 522'); return { rows: [ROW], total: 1 }; };

test('no index and the database down: getIndex throws, then does not ask again for 30 s', async () => {
  hub.clearIndexCache(); down = true; calls = 0;
  await assert.rejects(hub.getIndex(fetchRange));
  const first = calls;
  assert.ok(first > 0);
  await assert.rejects(hub.getIndex(fetchRange));
  assert.equal(calls, first, 'second call inside 30 s must not reach the database');
  now += 31_000; await assert.rejects(hub.getIndex(fetchRange));
  assert.ok(calls > first, 'after 30 s it tries again');
});

test('index loaded, then the database fails after the TTL: the old index is served, not an error', async () => {
  hub.clearIndexCache(); down = false; calls = 0;
  const ix = await hub.getIndex(fetchRange);
  assert.equal(ix.items.length, 1);
  const loaded = calls;
  now += 31 * 60 * 1000; down = true;
  const stale = await hub.getIndex(fetchRange);
  assert.equal(stale.items.length, 1);
  assert.ok(calls > loaded);
  const again = calls;
  await hub.getIndex(fetchRange);
  assert.equal(calls, again, 'retry is held back for 30 s');
  now += 31_000; down = false;
  const fresh = await hub.getIndex(fetchRange);
  assert.equal(fresh.items.length, 1);
  assert.ok(calls > again, 'database answers again: index refreshed');
  Date.now = realNow;
});
