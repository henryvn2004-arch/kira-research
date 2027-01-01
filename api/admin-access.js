// ============================================================
// KIRA RESEARCH — api/admin-access.js
// Admin endpoint: who may use the admin area, who tried to, and the admin_users list.
// Auth: Authorization: Bearer <jwt> (api/_lib/admin-auth.js). Writes are owner-only there.
//
//   GET   /api/admin-access?success=1|0&limit=100
//     → { me: { email, role }, admins: [{ email, role, active, source: 'env'|'table', note, last_success_at }],
//         users_table: 'ok'|'missing'|'error', attempts: [{ id, created_at, email, ip, success, method, detail }],
//         failures_24h, blocked_ips: [ip], limits, table_ready }
//   POST  /api/admin-access  { email, role?, note? }           → 201 { admin }
//   PATCH /api/admin-access  { email, role?, active?, note? }  → { admin }
//
// Admins come from two places: ADMIN_EMAILS (env, always owner, not editable here) and admin_users (migration 089).
// attempts come from admin_login_attempts (migration 083). Until a migration is applied its part stays empty.
// ============================================================
import { requireAdmin, adminEmails, isAdminEmail, resetRoleCache, LIMITS, ROLES, OWNER_ONLY } from './_lib/admin-auth.js';
import { logAudit } from './_lib/audit.js';

const EMAIL_RE = /^[^\s@",()]+@[^\s@",()]+\.[^\s@",()]+$/;
const COLS = 'email,role,active,created_at,created_by,note';

const rest = (path, method = 'GET', body) => {
  const key = process.env.SUPABASE_SERVICE_KEY;
  return fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: method === 'GET' ? '' : 'return=representation' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
};

/** admin_users rows without the emails already in ADMIN_EMAILS (env wins). */
async function tableAdmins() {
  try {
    const r = await rest(`admin_users?select=${COLS}&order=created_at.asc&limit=1000`);
    if (!r.ok) return { state: r.status === 404 ? 'missing' : 'error', rows: [] };
    const rows = await r.json();
    return { state: 'ok', rows: (Array.isArray(rows) ? rows : []).filter(a => !isAdminEmail(a.email)) };
  } catch (_) { return { state: 'error', rows: [] }; }
}

async function read(req, res, me) {
  const q = new URL(req.url, 'https://x').searchParams;
  const limit = Math.min(Math.max(parseInt(q.get('limit'), 10) || 100, 1), 500);
  const filter = q.get('success') === '1' ? '&success=eq.true' : q.get('success') === '0' ? '&success=eq.false' : '';
  const table = await tableAdmins();
  const admins = seen => [
    ...adminEmails().map(email => ({ email, role: 'owner', active: true, source: 'env' })),
    ...table.rows.map(a => ({ ...a, source: 'table' }))
  ].map(a => ({ ...a, last_success_at: seen[a.email] || null }));
  const base = { me: { email: me.user.email, role: me.role }, users_table: table.state, limits: LIMITS };

  const r = await rest(`admin_login_attempts?select=id,created_at,email,ip,success,method,detail&order=created_at.desc&limit=${limit}${filter}`);
  if (!r.ok) return res.status(200).json({ ...base, admins: admins({}), attempts: [], failures_24h: 0, blocked_ips: [], table_ready: false });
  const attempts = await r.json();
  const day = new Date(Date.now() - 864e5).toISOString();
  const fails = await (await rest(`admin_login_attempts?select=ip,created_at,detail&success=eq.false&created_at=gte.${encodeURIComponent(day)}&limit=2000`)).json().catch(() => []);
  const recentFail = Array.isArray(fails) ? fails : [];
  const win = Date.now() - LIMITS.windowMin * 60000;
  const perIp = {};
  for (const f of recentFail) {
    if (String(f.detail || '').startsWith(OWNER_ONLY)) continue;   // not counted by the throttle
    if (Date.parse(f.created_at) >= win && f.ip) perIp[f.ip] = (perIp[f.ip] || 0) + 1;
  }
  const lastOk = await (await rest('admin_login_attempts?select=email,created_at&success=eq.true&order=created_at.desc&limit=500')).json().catch(() => []);
  const seen = {};
  for (const a of Array.isArray(lastOk) ? lastOk : []) if (a.email && !seen[a.email]) seen[a.email] = a.created_at;
  return res.status(200).json({
    ...base, admins: admins(seen), attempts, failures_24h: recentFail.length,
    blocked_ips: Object.keys(perIp).filter(ip => perIp[ip] >= LIMITS.perIp), table_ready: true
  });
}

async function write(req, res, me) {
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); }
  catch (_) { return res.status(400).json({ error: 'invalid_json' }); }
  if (!body || typeof body !== 'object') return res.status(400).json({ error: 'invalid_json' });

  const email = String(body.email || '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return res.status(400).json({ error: 'invalid_email' });
  if (isAdminEmail(email)) return res.status(400).json({ error: 'env_admin' });
  const patch = {};
  if (body.role !== undefined) {
    if (!ROLES.includes(body.role)) return res.status(400).json({ error: 'invalid_role' });
    patch.role = body.role;
  }
  if (body.note !== undefined) patch.note = String(body.note || '').slice(0, 500) || null;
  const create = req.method === 'POST';
  if (!create && body.active !== undefined) {
    if (typeof body.active !== 'boolean') return res.status(400).json({ error: 'invalid_active' });
    patch.active = body.active;
  }
  if (!create && !Object.keys(patch).length) return res.status(400).json({ error: 'nothing_to_change' });

  const where = `admin_users?email=eq.${encodeURIComponent(email)}`;
  const found = await rest(`${where}&select=${COLS}`);
  if (found.status === 404) return res.status(409).json({ error: 'migration_required' });
  if (!found.ok) return res.status(502).json({ error: 'server_error' });
  const before = (await found.json())[0] || null;
  if (create && before) return res.status(409).json({ error: 'already_admin' });
  if (!create && !before) return res.status(404).json({ error: 'not_found' });

  const r = create
    ? await rest('admin_users', 'POST', { role: 'member', ...patch, email, created_by: me.user.email })
    : await rest(where, 'PATCH', patch);
  if (r.status === 409) return res.status(409).json({ error: 'already_admin' });
  if (!r.ok) { console.error('[admin-access] write failed:', r.status); return res.status(502).json({ error: 'server_error' }); }
  const admin = (await r.json())[0];
  resetRoleCache();   // this instance now; others within 60 s
  logAudit({ actor: me.user.email, action: create ? 'create' : 'update', resourceType: 'admin_user', resourceId: email,
    resourceLabel: email, diff: { before, after: admin }, req });
  return res.status(create ? 201 : 200).json({ admin });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const me = await requireAdmin(req);
  if (me.error) { res.status(me.status).json({ error: me.error }); return; }

  try {
    return req.method === 'GET' ? await read(req, res, me) : await write(req, res, me);
  } catch (err) {
    console.error('[admin-access] error:', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
