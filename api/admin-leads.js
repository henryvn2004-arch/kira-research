// ============================================================
// KIRA RESEARCH — api/admin-leads.js
// Admin endpoint to list + update Custom Research leads.
//
// Auth: client sends `Authorization: Bearer <supabase-jwt>`.
// We verify the JWT against Supabase Auth, pull the user's email,
// and check that it is an admin (api/_lib/admin-auth.js).
//
//   GET  /api/admin-leads               → { leads: [...] }
//   PATCH /api/admin-leads?id=<uuid>    body { status, notes? } → { ok }
// ============================================================

import { adminOrReply } from './_lib/admin-auth.js';

const SUPABASE_URL         = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

// ── Supabase REST helper (service-key, bypasses RLS) ───────
async function supabase(path, method = 'GET', body = null) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      'apikey': SUPABASE_SERVICE_KEY,
      'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': method === 'POST' || method === 'PATCH' ? 'return=representation' : ''
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Supabase ${res.status}: ${err}`);
  }
  return res.status === 204 ? null : res.json();
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Methods', 'GET,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

const STATUSES = new Set(['new', 'contacted', 'qualified', 'closed', 'rejected']);

// ── Handler ────────────────────────────────────────────────
export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }

  // 1) Verify JWT and admin whitelist before doing anything else.
  const user = await adminOrReply(req, res);
  if (!user) return;

  // 2) Dispatch by method.
  try {
    if (req.method === 'GET') {
      // Optional filters via querystring.
      const url    = new URL(req.url, `https://${req.headers.host || 'x'}`);
      const status = url.searchParams.get('status');
      const locale = url.searchParams.get('locale');

      const filters = ['order=created_at.desc', 'limit=200'];
      if (status && STATUSES.has(status)) filters.push(`status=eq.${status}`);
      if (locale && ['en', 'ja', 'ko', 'zh', 'tw'].includes(locale)) filters.push(`locale=eq.${locale}`);

      const leads = await supabase('leads?' + filters.join('&'));
      res.status(200).json({ leads });
      return;
    }

    if (req.method === 'PATCH') {
      const url = new URL(req.url, `https://${req.headers.host || 'x'}`);
      const id  = url.searchParams.get('id');
      if (!id) { res.status(400).json({ error: 'id_required' }); return; }

      let body;
      try {
        body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      } catch (_) {
        res.status(400).json({ error: 'invalid_json' });
        return;
      }

      const patch = {};
      if (body.status && STATUSES.has(body.status)) patch.status = body.status;
      if (typeof body.notes === 'string')           patch.notes  = body.notes.slice(0, 2000);
      if (Object.keys(patch).length === 0) {
        res.status(400).json({ error: 'no_fields' });
        return;
      }

      const updated = await supabase(`leads?id=eq.${encodeURIComponent(id)}`, 'PATCH', patch);
      res.status(200).json({ ok: true, lead: Array.isArray(updated) ? updated[0] : updated });
      return;
    }

    res.status(405).json({ error: 'method_not_allowed' });
  } catch (err) {
    console.error('[admin-leads] error:', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
