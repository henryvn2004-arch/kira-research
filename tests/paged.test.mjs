import test from 'node:test';
import assert from 'node:assert/strict';
import { pagedAll } from '../api/_lib/paged.js';

// A fake PostgREST: honours order/limit/offset but never returns more than 1,000 rows.
function fake(total) {
  const calls = [];
  const read = async (path) => {
    calls.push(path);
    const q = new URLSearchParams(path.split('?')[1]);
    const limit = Math.min(Number(q.get('limit')), 1000), off = Number(q.get('offset'));
    return Array.from({ length: Math.max(0, Math.min(limit, total - off)) }, (_, i) => ({ id: off + i }));
  };
  return { read, calls };
}

test('reads past the 1,000-row cap', async () => {
  const f = fake(2945);
  const rows = await pagedAll(f.read, 'report_queue?select=id');
  assert.equal(rows.length, 2945);
  assert.equal(new Set(rows.map((r) => r.id)).size, 2945);
  assert.equal(f.calls.length, 3);
});
test('an exact multiple of the page size ends on an empty page', async () => {
  const f = fake(2000);
  assert.equal((await pagedAll(f.read, 't?select=id')).length, 2000);
  assert.equal(f.calls.length, 3);
});
test('small and empty tables take one request', async () => {
  assert.equal((await pagedAll(fake(7).read, 't?select=id')).length, 7);
  assert.equal((await pagedAll(fake(0).read, 't?select=id')).length, 0);
});
test('order, limit and offset are appended to the query', async () => {
  const f = fake(1);
  await pagedAll(f.read, 'facts?select=id&key=eq.a', { order: 'confidence.desc,id.asc' });
  assert.equal(f.calls[0], 'facts?select=id&key=eq.a&order=confidence.desc,id.asc&limit=1000&offset=0');
  const g = fake(1);
  await pagedAll(g.read, 'facts');
  assert.match(g.calls[0], /^facts\?order=id&limit=1000/);
});
