// Unit tests for admin roles (ADMIN_EMAILS + admin_users), the owner-only write rule, and a guard that every
// api/admin-*.js goes through api/_lib/admin-auth.js. Supabase is a fetch stub: no secrets, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

process.env.SUPABASE_URL = 'https://sb.test';
process.env.SUPABASE_SERVICE_KEY = 'service-key';
process.env.ADMIN_EMAILS = 'boss@kira.test';

const { requireAdmin, resetRoleCache } = await import('../api/_lib/admin-auth.js');
const { default: accessHandler } = await import('../api/admin-access.js');

const TOKENS = Object.fromEntries(['boss@kira.test', 'member@kira.test', 'co@kira.test', 'off@kira.test', 'rando@x.test', 'new@kira.test']
  .map((email, i) => [email.split('@')[0], { id: `a0000000-0000-4000-8000-00000000000${i}`, email, email_confirmed_at: '2027-01-01T00:00:00Z' }]));
// the same people signed in on accounts whose email was never confirmed
for (const n of ['boss', 'member', 'co']) TOKENS[n + '-raw'] = { ...TOKENS[n], email_confirmed_at: null };
let attempts, users, audit, writes, tableStatus;

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url), method = init.method || 'GET';
  const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.pathname === '/auth/v1/user') {
    const t = String(init.headers.Authorization).replace('Bearer ', '');
    return TOKENS[t] ? json(TOKENS[t]) : json({}, 401);
  }
  const table = u.pathname.split('/').pop();
  if (table === 'admin_login_attempts') {
    if (method === 'POST') { attempts.push({ ...JSON.parse(init.body), created_at: new Date().toISOString() }); return new Response(null, { status: 201 }); }
    let rows = attempts;
    for (const f of ['success', 'email', 'ip']) {
      const v = u.searchParams.get(f);
      if (v) rows = rows.filter(a => String(a[f]) === v.slice(3));
    }
    for (const not of u.searchParams.getAll('detail')) rows = rows.filter(a => !a.detail.startsWith(not.replace(/^not\.like\./, '').replace(/\*$/, '')));
    return json(rows);
  }
  if (table === 'audit_log') { audit.push(JSON.parse(init.body)); return new Response(null, { status: 201 }); }
  if (table === 'admin_users') {
    if (tableStatus !== 200) return json({ message: 'no' }, tableStatus);
    const email = (u.searchParams.get('email') || '').slice(3);
    if (method === 'GET') return json(users.filter(a => (!email || a.email === email) && (!u.searchParams.get('active') || a.active)));
    writes.push({ method, body: JSON.parse(init.body) });
    if (method === 'POST') { const row = { active: true, ...JSON.parse(init.body) }; users.push(row); return json([row], 201); }
    const row = users.find(a => a.email === email);
    Object.assign(row, JSON.parse(init.body));
    return json([row]);
  }
  return json([]);
};

const reset = () => {
  attempts = []; audit = []; writes = []; tableStatus = 200; resetRoleCache();
  users = [
    { email: 'member@kira.test', role: 'member', active: true },
    { email: 'co@kira.test', role: 'owner', active: true },
    { email: 'off@kira.test', role: 'owner', active: false }
  ];
};

const call = async (handler, method, token, body, url = '/api/admin-access') => {
  const res = { code: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, send(b) { this.body = b; return this; }, end() { return this; } };
  const req = { method, url, query: {}, body, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'x-forwarded-for': '9.9.9.9' } };
  await handler(req, res);
  return res;
};
const gate = (method, token) => requireAdmin({ method, url: '/api/x', headers: { authorization: 'Bearer ' + token, 'x-forwarded-for': '9.9.9.9' } });

test('no Bearer 401, bad token 401, not listed 403', async () => {
  reset();
  assert.equal((await call(accessHandler, 'GET')).code, 401);
  assert.equal((await call(accessHandler, 'POST', null, {})).code, 401);
  assert.equal((await call(accessHandler, 'GET', 'nope')).code, 401);
  assert.equal((await call(accessHandler, 'GET', 'rando')).code, 403);
  assert.equal((await call(accessHandler, 'GET', 'off')).code, 403, 'a disabled row gives nothing');
});

test('roles: env is owner even if the table says otherwise; rows give their role', async () => {
  reset();
  users.push({ email: 'boss@kira.test', role: 'member', active: false });
  assert.equal((await gate('POST', 'boss')).role, 'owner');
  assert.equal((await gate('GET', 'member')).role, 'member');
  assert.equal((await gate('DELETE', 'co')).role, 'owner');
});

test('member reads (200), member writes are 403 owner_only, owner writes', async () => {
  reset();
  assert.equal((await call(accessHandler, 'GET', 'member')).code, 200);
  assert.equal((await gate('HEAD', 'member')).role, 'member');
  for (const m of ['POST', 'PATCH']) {
    const r = await call(accessHandler, m, 'member', { email: 'new@x.test' });
    assert.deepEqual([r.code, r.body.error], [403, 'owner_only']);
  }
  for (const m of ['PUT', 'DELETE']) assert.equal((await gate(m, 'member')).error, 'owner_only');
  assert.equal(writes.length, 0);
  assert.equal((await call(accessHandler, 'POST', 'boss', { email: 'New@X.test' })).code, 201);
  assert.deepEqual(writes[0].body, { role: 'member', email: 'new@x.test', created_by: 'boss@kira.test' });
  assert.equal(audit[0].resource_type, 'admin_user');
});

test('refused writes are logged but never throttle the member', async () => {
  reset();
  for (let i = 0; i < 20; i++) assert.equal((await gate('POST', 'member')).status, 403);
  assert.equal(attempts.filter(a => !a.success && a.detail.startsWith('owner_only')).length, 20);
  assert.equal((await gate('GET', 'member')).role, 'member');
  assert.deepEqual((await call(accessHandler, 'GET', 'boss')).body.blocked_ips, []);
});

test('table admins need a confirmed email; env admins are unchanged', async () => {
  reset();
  for (const t of ['member-raw', 'co-raw']) {
    const r = await call(accessHandler, 'GET', t);
    assert.deepEqual([r.code, r.body], [403, { error: 'email_not_confirmed' }]);
  }
  for (let i = 0; i < 6; i++) assert.equal((await gate('GET', 'member-raw')).status, 403);
  assert.equal((await gate('GET', 'member')).role, 'member', 'no email throttle from unconfirmed tries');
  assert.equal((await call(accessHandler, 'GET', 'member')).code, 200);
  assert.equal((await gate('POST', 'boss-raw')).role, 'owner');
});

test('empty ADMIN_EMAILS is 500 even when the table has rows', async () => {
  reset();
  const keep = process.env.ADMIN_EMAILS; process.env.ADMIN_EMAILS = '';
  try {
    for (const t of ['boss', 'co', 'member']) assert.equal((await call(accessHandler, 'GET', t)).code, 500);
  } finally { process.env.ADMIN_EMAILS = keep; }
});

test('unreadable or missing table: only env admins get in', async () => {
  for (const status of [404, 500]) {
    reset();
    tableStatus = status;
    assert.equal((await gate('GET', 'member')).status, 403);
    assert.equal((await gate('GET', 'co')).status, 403);
    const r = await call(accessHandler, 'GET', 'boss');
    assert.equal(r.code, 200);
    assert.equal(r.body.users_table, status === 404 ? 'missing' : 'error');
    assert.deepEqual(r.body.admins.map(a => [a.email, a.source]), [['boss@kira.test', 'env']]);
  }
  reset(); tableStatus = 404;
  const w = await call(accessHandler, 'POST', 'boss', { email: 'new@x.test' });
  assert.deepEqual([w.code, w.body.error], [409, 'migration_required']);
});

test('manage admins: validation, env emails locked, disable takes effect', async () => {
  reset();
  const err = async (m, body) => (await call(accessHandler, m, 'boss', body)).body.error;
  assert.equal(await err('POST', { email: 'not-an-email' }), 'invalid_email');
  assert.equal(await err('POST', { email: 'BOSS@kira.test' }), 'env_admin');
  assert.equal(await err('PATCH', { email: 'boss@kira.test', active: false }), 'env_admin');
  assert.equal(await err('POST', { email: 'member@kira.test' }), 'already_admin');
  assert.equal(await err('POST', { email: 'n@x.test', role: 'root' }), 'invalid_role');
  assert.equal(await err('PATCH', { email: 'member@kira.test', active: 'no' }), 'invalid_active');
  assert.equal(await err('PATCH', { email: 'ghost@x.test', active: false }), 'not_found');
  assert.equal(writes.length, 0);
  assert.equal((await gate('GET', 'member')).role, 'member');
  assert.equal((await call(accessHandler, 'PATCH', 'boss', { email: 'member@kira.test', active: false })).code, 200);
  assert.equal((await gate('GET', 'member')).status, 403, 'cache cleared on write');
});

const files = readdirSync(new URL('../api/', import.meta.url)).filter(f => /^admin-.*\.js$/.test(f));

test('guard: every api/admin-*.js uses the shared gate and none reads ADMIN_EMAILS itself', () => {
  assert.ok(files.length >= 28);
  for (const f of files) {
    const src = readFileSync(new URL('../api/' + f, import.meta.url), 'utf8');
    assert.match(src, /await (requireAdmin|adminOrReply)\(req/, f);
    assert.doesNotMatch(src, /process\.env\.ADMIN_EMAILS/, f);
  }
});

test('every admin endpoint: 401 without a token, and a member cannot write through it', async () => {
  for (const f of files) {
    const { default: handler } = await import('../api/' + f);
    for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
      reset();
      const url = '/api/' + f.replace('.js', '');
      const anon = await call(handler, method, null, {}, url);
      assert.ok([401, 405].includes(anon.code), `${f} ${method} anonymous → ${anon.code}`);
      if (method === 'GET') continue;
      const member = await call(handler, method, 'member', {}, url);
      assert.ok([403, 405].includes(member.code), `${f} ${method} member → ${member.code}`);
      assert.equal(writes.length, 0);
    }
  }
});
