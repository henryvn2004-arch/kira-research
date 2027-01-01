// ============================================================
// KIRA RESEARCH — api/_lib/admin-auth.js
// Fail-closed admin gate. Bearer is verified by Supabase (/auth/v1/user), then the email needs a role from either:
//   1. ADMIN_EMAILS (env): always 'owner'; the table cannot change or disable it.
//   2. admin_users (migration 089): an active row gives its role. Cached 60 s per instance. A missing or
//      unreadable table gives nobody anything, so only (1) is left. The account's email must be confirmed
//      (else 403 email_not_confirmed), so nobody gets in by registering a listed address first.
// An empty/missing ADMIN_EMAILS means nobody is admin, table rows included (never "everybody").
// Only 'owner' may write: any method other than GET/HEAD/OPTIONS by a 'member' is 403 owner_only.
//
// Attempts are logged to admin_login_attempts (migration 083) and throttled: 10 failures per IP or 5 per email
// in 15 minutes → 429. owner_only refusals are logged but not counted, so a member who tries a write can still read.
// email_not_confirmed refusals count per IP, not per email.
// Logging and counting are best-effort: if the log table is missing or unreachable the gate
// still decides on the two sources above (it never lets anyone in because the log failed, and never locks out for it).
// ============================================================
export const LIMITS = { windowMin: 15, perIp: 10, perEmail: 5, successEveryMin: 30 };
export const OWNER_ONLY = 'owner_only';   // start of the log detail for a member's refused write
export const ROLES = ['owner', 'member'];
export const UNCONFIRMED = 'email_not_confirmed';
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ROLE_TTL_MS = 60000;

export async function bearerUser(req) {
  const m = String((req.headers && req.headers['authorization']) || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: process.env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${m[1]}` }
  });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? { id: u.id, email: (u.email || '').toLowerCase(), confirmed: !!(u.email_confirmed_at || u.confirmed_at) } : null;
}

export function adminEmails() {
  return (process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

export function isAdminEmail(email, list = adminEmails()) {
  return list.length > 0 && list.includes(String(email || '').toLowerCase());
}

export function clientIp(req) {
  const h = (req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '';
  return String(h).split(',')[0].trim() || 'unknown';
}

function sbHeaders(extra) {
  const k = process.env.SUPABASE_SERVICE_KEY;
  return { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/json', ...extra };
}

/** Failed attempts from `value` (an ip or an email) in the window. 0 when the table cannot be read. */
export async function recentFailures(field, value) {
  if (!value || (field !== 'ip' && field !== 'email')) return 0;
  try {
    const since = new Date(Date.now() - LIMITS.windowMin * 60000).toISOString();
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/admin_login_attempts?${field}=eq.${encodeURIComponent(value)}` +
      `&success=eq.false&detail=not.like.${OWNER_ONLY}*${field === 'email' ? `&detail=not.like.${UNCONFIRMED}*` : ''}&created_at=gte.${encodeURIComponent(since)}&select=id&limit=50`, { headers: sbHeaders() });
    if (!r.ok) return 0;
    const rows = await r.json();
    return Array.isArray(rows) ? rows.length : 0;
  } catch (_) { return 0; }
}

const lastSuccess = new Map(); // email → ms, per warm instance: keeps the log to one success per admin per 30 min

async function logAttempt(req, { email, success, detail }) {
  try {
    if (success) {
      const prev = lastSuccess.get(email) || 0;
      if (Date.now() - prev < LIMITS.successEveryMin * 60000) return;
      lastSuccess.set(email, Date.now());
    }
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/admin_login_attempts`, {
      method: 'POST',
      headers: sbHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify({
        email: email || null, ip: clientIp(req), success, method: 'bearer',
        detail: `${detail} ${req.method || ''} ${String(req.url || '').split('?')[0]}`.trim().slice(0, 200)
      })
    });
  } catch (_) { /* best-effort */ }
}

let roleCache = { at: 0, rows: null };
export function resetRoleCache() { roleCache = { at: 0, rows: null }; }

/** Role of an active admin_users row, else null. A failed read is not cached and grants nothing. */
async function tableRole(email) {
  if (!email) return null;
  if (!roleCache.rows || Date.now() - roleCache.at >= ROLE_TTL_MS) {
    try {
      const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/admin_users?select=email,role,active&active=eq.true&limit=1000`, { headers: sbHeaders() });
      const rows = r.ok ? await r.json() : null;
      roleCache = { at: Date.now(), rows: Array.isArray(rows) ? rows : null };
    } catch (_) { resetRoleCache(); }
  }
  const row = (roleCache.rows || []).find(a => a.email === email && a.active === true);
  return row && ROLES.includes(row.role) ? row.role : null;
}

/** → { user, role } when this request is allowed, else { status, error }. */
export async function requireAdmin(req) {
  const list = adminEmails();
  if (!list.length) return { status: 500, error: 'admin_not_configured' };
  if (!/^Bearer\s+\S/i.test(String((req.headers && req.headers['authorization']) || ''))) return { status: 401, error: 'unauthenticated' };
  if (await recentFailures('ip', clientIp(req)) >= LIMITS.perIp) return { status: 429, error: 'too_many_attempts' };
  const user = await bearerUser(req).catch(() => null);
  if (!user) { await logAttempt(req, { success: false, detail: 'invalid_token' }); return { status: 401, error: 'unauthenticated' }; }
  const fromEnv = isAdminEmail(user.email, list);
  const role = fromEnv ? 'owner' : await tableRole(user.email);
  if (!role) {
    await logAttempt(req, { email: user.email, success: false, detail: 'not_admin' });
    if (await recentFailures('email', user.email) >= LIMITS.perEmail) return { status: 429, error: 'too_many_attempts' };
    return { status: 403, error: 'not_admin' };
  }
  if (!fromEnv && !user.confirmed) {
    await logAttempt(req, { email: user.email, success: false, detail: UNCONFIRMED });
    return { status: 403, error: UNCONFIRMED };
  }
  if (role !== 'owner' && !READ_METHODS.has(req.method)) {
    await logAttempt(req, { email: user.email, success: false, detail: OWNER_ONLY });
    return { status: 403, error: 'owner_only' };
  }
  await logAttempt(req, { email: user.email, success: true, detail: 'ok' });
  return { user: { id: user.id, email: user.email }, role };
}

/** Sends the error from requireAdmin; returns the user, or null once a response was sent. */
export async function adminOrReply(req, res) {
  const a = await requireAdmin(req);
  if (a.error) { res.status(a.status).json({ error: a.error }); return null; }
  return a.user;
}
