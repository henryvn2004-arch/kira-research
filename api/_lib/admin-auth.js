// ============================================================
// KIRA RESEARCH — api/_lib/admin-auth.js
// Fail-closed admin gate. Bearer is verified by Supabase (/auth/v1/user), then the email must be in ADMIN_EMAILS.
// An empty/missing ADMIN_EMAILS means nobody is admin (never "everybody").
//
// Attempts are logged to admin_login_attempts (migration 083) and throttled: 10 failures per IP or 5 per email
// in 15 minutes → 429. Logging and counting are best-effort: if the table is missing or unreachable the gate
// still decides on ADMIN_EMAILS alone (it never lets anyone in because the log failed, and never locks out for it).
// ============================================================
export const LIMITS = { windowMin: 15, perIp: 10, perEmail: 5, successEveryMin: 30 };

export async function bearerUser(req) {
  const m = String((req.headers && req.headers['authorization']) || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: process.env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${m[1]}` }
  });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? { id: u.id, email: (u.email || '').toLowerCase() } : null;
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
      `&success=eq.false&created_at=gte.${encodeURIComponent(since)}&select=id&limit=50`, { headers: sbHeaders() });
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

/** → { user } when admin, else { status, error }. */
export async function requireAdmin(req) {
  const list = adminEmails();
  if (!list.length) return { status: 500, error: 'admin_not_configured' };
  if (!/^Bearer\s+\S/i.test(String((req.headers && req.headers['authorization']) || ''))) return { status: 401, error: 'unauthenticated' };
  if (await recentFailures('ip', clientIp(req)) >= LIMITS.perIp) return { status: 429, error: 'too_many_attempts' };
  const user = await bearerUser(req).catch(() => null);
  if (!user) { await logAttempt(req, { success: false, detail: 'invalid_token' }); return { status: 401, error: 'unauthenticated' }; }
  if (!isAdminEmail(user.email, list)) {
    await logAttempt(req, { email: user.email, success: false, detail: 'not_admin' });
    if (await recentFailures('email', user.email) >= LIMITS.perEmail) return { status: 429, error: 'too_many_attempts' };
    return { status: 403, error: 'not_admin' };
  }
  await logAttempt(req, { email: user.email, success: true, detail: 'ok' });
  return { user };
}

/** Sends the error from requireAdmin; returns the user, or null once a response was sent. */
export async function adminOrReply(req, res) {
  const a = await requireAdmin(req);
  if (a.error) { res.status(a.status).json({ error: a.error }); return null; }
  return a.user;
}
