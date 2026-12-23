// Run: node --test tests/owner-notice.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'k', RESEND_API_KEY: 'k', ADMIN_EMAILS: 'owner@example.com' });
let mails = [], rowsThisHour = 1, resendOk = true;
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('api.resend.com')) {
    await new Promise(r => setTimeout(r, 20));      // slow send: only an awaited one is recorded before the response
    mails.push(JSON.parse(o.body));
    return new Response('{}', { status: resendOk ? 200 : 500 });
  }
  if (o.method === 'POST') return new Response(JSON.stringify([{ id: 1 }]), { status: 201 });
  if (url.includes('created_at=gte')) return new Response('[]', { headers: { 'content-range': `0-0/${rowsThisHour}` } });
  return new Response('[]', { headers: { 'content-range': '*/0' } });
};
const call = async (path, body) => {
  const { default: handler } = await import(path);
  const res = { code: 0, seen: 0, setHeader() {}, status(c) { this.code = c; return this; }, json() { this.seen = mails.length; return this; }, end() {} };
  mails = [];
  await handler({ method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' }, body }, res);
  return res;
};
const toOwner = () => mails.filter(m => m.to.includes('owner@example.com'));

test('a list request tells the owner, with the reader as reply-to', async () => {
  const res = await call('../api/topic-request.js', { email: 'buyer@example.com', keyword: 'List: Philippines Lifting', locale: 'en' });
  assert.equal(res.code, 200);
  assert.equal(toOwner().length, 1);
  assert.equal(toOwner()[0].reply_to, 'buyer@example.com');
  assert.match(toOwner()[0].text, /List: Philippines Lifting/);
});
test('past the per-IP cap the owner is not mailed', async () => {
  rowsThisHour = 11;
  assert.equal((await call('../api/topic-request.js', { email: 'b@example.com', keyword: 'spam words' })).code, 200);
  assert.equal(toOwner().length, 0);
  rowsThisHour = 1;
});
test('a failed send never fails the request', async () => {
  resendOk = false;
  assert.equal((await call('../api/topic-request.js', { email: 'c@example.com', keyword: 'solar pumps' })).code, 200);
  resendOk = true;
});
test('the waitlist notice is sent before the response', async () => {
  const res = await call('../api/waitlist.js', { email: 'w@example.com', plan: 'report' });
  assert.equal(res.code, 200);
  assert.equal(toOwner().length, 1);
  assert.equal(res.seen, 1);
});
