// Market maps are off on kiraresearch.com (owner, 2026-12-17, Paddle review): every map URL answers 410 and no page links to them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../api/market-maps.js';
import { getMapFacts } from '../api/_lib/bizdirect-cite.js';

function mockRes() {
  const r = { headers: {}, statusCode: 200, body: '' };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; return r; };
  r.status = (c) => { r.statusCode = c; return r; };
  r.send = (b) => { r.body = String(b); return r; };
  r.json = (o) => { r.body = JSON.stringify(o); return r; };
  r.end = () => r;
  return r;
}

test('every market-map route answers 410 Gone, noindex, with a link to the library', async () => {
  delete process.env.MARKET_MAPS_PUBLIC;
  for (const [q, loc] of [[{ type: 'map', loc: 'en', country: 'vietnam', segment: 'coffee' }, 'en'], [{ type: 'hub', loc: 'ja' }, 'ja'], [{ type: 'country', loc: 'zh', country: 'vietnam' }, 'zh']]) {
    const res = mockRes();
    await handler({ method: 'GET', query: q }, res);
    assert.equal(res.statusCode, 410);
    assert.match(res.headers['x-robots-tag'], /noindex/);
    assert.ok(res.body.includes(`href="/${loc}/library"`));
  }
  const res = mockRes();
  await handler({ method: 'GET', query: { type: 'list' } }, res);
  assert.equal(res.statusCode, 410);
});

test('no BizDirect company-count sentence while maps are off', async () => {
  delete process.env.MARKET_MAPS_PUBLIC;
  assert.equal(await getMapFacts('vietnam', 'coffee', 'en'), null);
});

test('nav, footer, homepage and llms.txt carry no market-map link', () => {
  const files = ['js/nav.js', 'llms.txt', ...['en', 'ja', 'ko', 'zh'].flatMap((l) => [`${l}/index.html`, `${l}/about.html`, `${l}/profile.html`])];
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'), /market-maps/, f);
});
