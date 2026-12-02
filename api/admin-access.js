// ============================================================
// KIRA RESEARCH — api/admin-access.js
// Admin endpoint (read-only): who may use the admin area and who tried to.
// Auth: Authorization: Bearer <jwt> + email in ADMIN_EMAILS (api/_lib/admin-auth.js).
//
//   GET /api/admin-access?success=1|0&limit=100
//     → { admins: [{ email, last_success_at }], attempts: [{ id, created_at, email, ip, success, method, detail }],
//         failures_24h, blocked_ips: [ip], limits, table_ready }
//
// admins = the ADMIN_EMAILS env var (the only source). attempts come from admin_login_attempts (migration 083);
// until that migration is applied table_ready is false and the lists are empty.
// ============================================================
import { adminOrReply, adminEmails, LIMITS } from './_lib/admin-auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const me = await adminOrReply(req, res);
  if (!me) return;

  const q = new URL(req.url, 'https://x').searchParams;
  const limit = Math.min(Math.max(parseInt(q.get('limit'), 10) || 100, 1), 500);
  const filter = q.get('success') === '1' ? '&success=eq.true' : q.get('success') === '0' ? '&success=eq.false' : '';
  const key = process.env.SUPABASE_SERVICE_KEY;
  const get = p => fetch(`${process.env.SUPABASE_URL}/rest/v1/${p}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  try {
    const r = await get(`admin_login_attempts?select=id,created_at,email,ip,success,method,detail&order=created_at.desc&limit=${limit}${filter}`);
    if (!r.ok) {
      return res.status(200).json({ admins: adminEmails().map(email => ({ email, last_success_at: null })), attempts: [], failures_24h: 0, blocked_ips: [], limits: LIMITS, table_ready: false });
    }
    const attempts = await r.json();
    const day = new Date(Date.now() - 864e5).toISOString();
    const recentFail = (await (await get(`admin_login_attempts?select=ip,created_at&success=eq.false&created_at=gte.${encodeURIComponent(day)}&limit=2000`)).json().catch(() => [])) || [];
    const win = Date.now() - LIMITS.windowMin * 60000;
    const perIp = {};
    for (const f of recentFail) if (Date.parse(f.created_at) >= win && f.ip) perIp[f.ip] = (perIp[f.ip] || 0) + 1;
    const lastOk = await (await get(`admin_login_attempts?select=email,created_at&success=eq.true&order=created_at.desc&limit=500`)).json().catch(() => []);
    const seen = {};
    for (const a of Array.isArray(lastOk) ? lastOk : []) if (a.email && !seen[a.email]) seen[a.email] = a.created_at;
    res.status(200).json({
      admins: adminEmails().map(email => ({ email, last_success_at: seen[email] || null })),
      attempts, failures_24h: Array.isArray(recentFail) ? recentFail.length : 0,
      blocked_ips: Object.keys(perIp).filter(ip => perIp[ip] >= LIMITS.perIp), limits: LIMITS, table_ready: true
    });
  } catch (err) {
    console.error('[admin-access] error:', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
