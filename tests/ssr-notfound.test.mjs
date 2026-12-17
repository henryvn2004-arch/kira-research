import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://supabase.test';
process.env.SUPABASE_SERVICE_KEY = 'x';
const { default: handler, notFoundHtml } = await import('../api/ssr.js');
const { loadTemplate } = await import('../api/_lib/ssr.js');

const fakeRes = () => {
  const r = { headers: {}, code: 200, body: '' };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; };
  r.status = (c) => { r.code = c; return r; };
  r.send = (b) => { r.body = b; return r; };
  r.end = () => r;
  return r;
};

test('notFoundHtml: own title, noindex, link back, no loading dots', async () => {
  const tpl = await loadTemplate('report', { headers: {} });
  const html = notFoundHtml(tpl, 'report', 'en');
  assert.match(html, /<title>Report not found \| KIRA Research<\/title>/);
  assert.match(html, /<meta name="robots" content="noindex,follow"/);
  assert.match(html, /href="\/en\/library"/);
  assert.doesNotMatch(html, /rd-loading/);
  assert.match(notFoundHtml(tpl, 'report', 'ja'), /href="\/ja\/library"/);
  const ins = notFoundHtml(await loadTemplate('insight', { headers: {} }), 'insight', 'ko');
  assert.match(ins, /href="\/ko\/insights\/"/);
});

test('handler: unknown slug of every type is HTTP 404 + noindex; a known topic stays 200', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    const url = String(u);
    if (url.includes('/rest/v1/topics?slug=eq.real-topic')) {
      return new Response(JSON.stringify([{ id: 1, slug: 'real-topic', title: 'Real topic', year: 2026, signals: {}, questions: [], country: { name: 'Vietnam' } }]), { status: 200 });
    }
    return new Response('[]', { status: 200, headers: { 'content-range': '*/0' } });
  };
  try {
    for (const type of ['report', 'insight', 'transcript']) {
      const res = fakeRes();
      await handler({ method: 'GET', url: `/api/ssr?type=${type}&loc=en&slug=no-such-thing-here`, headers: { host: 'x' } }, res);
      assert.equal(res.code, 404, type);
      assert.equal(res.headers['x-robots-tag'], 'noindex');
      assert.match(res.body, /not found \| KIRA Research<\/title>/i);
    }
    const soon = fakeRes();
    await handler({ method: 'GET', url: '/api/ssr?type=report&loc=en&slug=real-topic', headers: { host: 'x' } }, soon);
    assert.equal(soon.code, 200);
    assert.match(soon.body, /Real topic/);
  } finally { globalThis.fetch = realFetch; }
});
