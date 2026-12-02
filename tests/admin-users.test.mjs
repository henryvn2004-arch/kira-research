// Unit tests for the admin gate (api/_lib/admin-auth.js), the Users endpoint and the access endpoint.
// Supabase is replaced by a fetch stub, so no secrets or network are needed.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://sb.test';
process.env.SUPABASE_SERVICE_KEY = 'service-key';
process.env.ADMIN_EMAILS = 'boss@kira.test';

const { default: usersHandler } = await import('../api/admin-users.js');
const { default: accessHandler } = await import('../api/admin-access.js');
const { default: statsHandler } = await import('../api/admin-stats.js');
const data = await import('../api/_lib/admin-users-data.js');

const DAY = 864e5, iso = d => new Date(Date.now() - d * DAY).toISOString();
const TOKENS = { admin: { id: 'a0000000-0000-4000-8000-000000000000', email: 'boss@kira.test' }, rando: { id: 'b0000000-0000-4000-8000-000000000000', email: 'rando@x.test' } };
const authUsers = Array.from({ length: 30 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, email: `user${i}@x.test`, created_at: iso(60 - i),
  last_sign_in_at: i % 3 === 0 ? iso(2) : null, app_metadata: { provider: i % 2 ? 'google' : 'email' }
}));
let attempts;

globalThis.fetch = async (url, init = {}) => {
  const u = String(url), json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.endsWith('/auth/v1/user')) {
    const t = String(init.headers.Authorization).replace('Bearer ', '');
    return TOKENS[t] ? json(TOKENS[t]) : json({}, 401);
  }
  if (u.includes('/auth/v1/admin/users?')) return json({ users: authUsers });
  if (u.includes('/rest/v1/admin_login_attempts')) {
    if ((init.method || 'GET') === 'POST') { attempts.push(JSON.parse(init.body)); return new Response(null, { status: 201 }); }
    const failsOnly = u.includes('success=eq.false');
    return json(attempts.filter(a => !failsOnly || !a.success).map(a => ({ ...a, created_at: new Date().toISOString() })));
  }
  if (u.includes('/rest/v1/purchases?')) return json([
    { user_id: authUsers[1].id, amount: '31.00', currency: 'USD', locale: 'en', status: 'completed', created_at: iso(3), guest: false },
    { user_id: authUsers[1].id, amount: '45.00', currency: 'USD', locale: 'ja', status: 'completed', created_at: iso(1), guest: false },
    { user_id: authUsers[2].id, amount: '31.00', currency: 'USD', locale: 'en', status: 'refunded', created_at: iso(5), guest: true }
  ]);
  if (u.includes('/rest/v1/')) return json([]);
  return json({}, 404);
};

const call = async (handler, url, token) => {
  const res = { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  const req = { method: 'GET', url, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'x-forwarded-for': '9.9.9.9' } };
  await handler(req, res);
  return res;
};
const reset = () => { attempts = []; data.resetCache(); };

test('no Bearer → 401, nothing logged', async () => {
  reset();
  assert.equal((await call(usersHandler, '/api/admin-users')).code, 401);
  assert.equal(attempts.length, 0);
});

test('invalid token → 401 and logged as a failure', async () => {
  reset();
  assert.equal((await call(usersHandler, '/api/admin-users', 'nope')).code, 401);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].success, false);
});

test('signed-in non-admin → 403 and logged with the email', async () => {
  reset();
  assert.equal((await call(usersHandler, '/api/admin-users', 'rando')).code, 403);
  assert.equal(attempts[0].email, 'rando@x.test');
});

test('empty ADMIN_EMAILS fails closed (500, even for a valid token)', async () => {
  reset();
  const keep = process.env.ADMIN_EMAILS; process.env.ADMIN_EMAILS = '';
  assert.equal((await call(usersHandler, '/api/admin-users', 'admin')).code, 500);
  process.env.ADMIN_EMAILS = keep;
});

test('too many failures from one IP → 429, even with an admin token', async () => {
  reset();
  for (let i = 0; i < 10; i++) await call(usersHandler, '/api/admin-users', 'nope');
  assert.equal((await call(usersHandler, '/api/admin-users', 'admin')).code, 429);
});

test('admin → 200, all accounts, server-side pagination', async () => {
  reset();
  const r1 = await call(usersHandler, '/api/admin-users?per_page=10&page=1', 'admin');
  assert.equal(r1.code, 200);
  assert.equal(r1.body.total, 30);
  assert.equal(r1.body.users.length, 10);
  assert.equal(r1.body.pages, 3);
  const r3 = await call(usersHandler, '/api/admin-users?per_page=10&page=3', 'admin');
  assert.equal(r3.body.users.length, 10);
  assert.notEqual(r1.body.users[0].id, r3.body.users[0].id);
  assert.equal(attempts.filter(a => a.success).length, 1, 'success logged once per admin');
});

test('search, filters and sort', async () => {
  reset();
  const q = await call(usersHandler, '/api/admin-users?q=USER1', 'admin');
  assert.ok(q.body.users.every(u => u.email.includes('user1')));
  const buyers = await call(usersHandler, '/api/admin-users?filter=buyers', 'admin');
  assert.deepEqual(buyers.body.users.map(u => u.email), ['user1@x.test']);
  assert.equal(buyers.body.users[0].total_spend, 76);
  assert.deepEqual(buyers.body.users[0].locales_bought, ['en', 'ja']);
  const non = await call(usersHandler, '/api/admin-users?filter=nonbuyers&per_page=100', 'admin');
  assert.equal(non.body.total, 29, 'refunded-only accounts count as not bought');
  const active = await call(usersHandler, '/api/admin-users?filter=active30&per_page=100', 'admin');
  assert.equal(active.body.total, 10);
  const spend = await call(usersHandler, '/api/admin-users?sort=spend&per_page=1', 'admin');
  assert.equal(spend.body.users[0].email, 'user1@x.test');
});

test('detail needs a uuid', async () => {
  reset();
  assert.equal((await call(usersHandler, '/api/admin-users?id=not-a-uuid', 'admin')).code, 400);
});

test('access endpoint: gated, lists admins', async () => {
  reset();
  assert.equal((await call(accessHandler, '/api/admin-access')).code, 401);
  assert.equal((await call(accessHandler, '/api/admin-access', 'rando')).code, 403);
  const ok = await call(accessHandler, '/api/admin-access', 'admin');
  assert.equal(ok.code, 200);
  assert.deepEqual(ok.body.admins.map(a => a.email), ['boss@kira.test']);
  assert.equal(ok.body.table_ready, true);
});

test('stats endpoint: gated, adds user numbers', async () => {
  reset();
  assert.equal((await call(statsHandler, '/api/admin-stats', 'rando')).code, 403);
  const ok = await call(statsHandler, '/api/admin-stats', 'admin');
  assert.equal(ok.code, 200);
  assert.equal(ok.body.users.accounts_total, 30);
  assert.equal(ok.body.users.new_7d, 0);
  assert.ok(ok.body.users.at_risk >= 1);
});

test('summarise: at risk = older than 7 days, never bought, signed in within 30 days', () => {
  const accounts = [
    { id: 1, created_at: iso(20), last_sign_in_at: iso(3), purchase_count: 0 },
    { id: 2, created_at: iso(20), last_sign_in_at: iso(3), purchase_count: 1 },
    { id: 3, created_at: iso(2), last_sign_in_at: iso(1), purchase_count: 0 },
    { id: 4, created_at: iso(90), last_sign_in_at: iso(60), purchase_count: 0 }
  ];
  const s = data.summarise(accounts, [{ status: 'completed', amount: '10', created_at: iso(2) }, { status: 'completed', amount: '5', created_at: iso(20) }]);
  assert.equal(s.at_risk, 1);
  assert.equal(s.new_7d, 1);
  assert.equal(s.revenue_7d, 10);
  assert.equal(s.revenue_30d, 15);
});
