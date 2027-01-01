// ============================================================
// KIRA RESEARCH — api/admin-geo-hits.js
// AI visibility numbers for the admin GEO page (GEO G7).
//   GET /api/admin-geo-hits?days=7|30|90   (default 30)
//   → { days, bots:[{name,kind,total,days:{YYYY-MM-DD:n}}], top_paths:[{path,total}], referrals:[{src,visits}], note }
// Bots: table geo_hits (migration 067). Referrals: site_events.src for the AI assistants (track.js).
// The sums come from the SQL function admin_geo_hits_summary (migration 090).
// Auth: Bearer <supabase-jwt>, admin via api/_lib/admin-auth.js.
// ============================================================
import { requireAdmin } from './_lib/admin-auth.js';
import { shapeGeoSummary } from './_lib/geo-hits-summary.js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const H = () => ({ apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` });
const REFS = ['chatgpt.com', 'perplexity.ai', 'gemini.google.com', 'copilot.microsoft.com', 'claude.ai'];

// One SQL call (migration 090) instead of paging through every row and adding them up here.
// Returns null when the function is not there yet (migration not applied).
async function summary(since, refs) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_geo_hits_summary`, {
    method: 'POST', headers: { ...H(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_day: since.slice(0, 10), p_since: since, p_refs: refs })
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`summary ${r.status}`);
  return r.json();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
  const gate = await requireAdmin(req);
  // This endpoint has always answered 401 "unauthorized" to anyone who is not an admin.
  if (gate.error === 'unauthenticated' || gate.error === 'not_admin') return res.status(401).json({ error: 'unauthorized' });
  if (gate.error) return res.status(gate.status).json({ error: gate.error });
  const days = [7, 30, 90].includes(Number(req.query && req.query.days)) ? Number(req.query.days) : 30;
  const since = new Date(Date.now() - days * 864e5).toISOString();
  try {
    const sum = await summary(since, REFS);
    const shaped = shapeGeoSummary(sum);
    res.status(200).json({
      days,
      available: sum !== null,
      bots: shaped.bots,
      top_paths: shaped.top_paths,
      referrals: sum === null ? REFS.map(src => ({ src, visits: 0 })) : shaped.referrals,
      note: 'Crawler counts only include requests that reached the server; pages served from the edge cache are not counted.',
    });
  } catch (err) {
    console.error('[admin-geo-hits]', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
