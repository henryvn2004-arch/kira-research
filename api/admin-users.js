// ============================================================
// KIRA RESEARCH — api/admin-users.js
// Admin endpoint (read-only): every account in auth.users with its purchases.
// Auth: Authorization: Bearer <jwt> + email in ADMIN_EMAILS (api/_lib/admin-auth.js, fail-closed, throttled).
//
//   GET /api/admin-users?q=&filter=all|buyers|nonbuyers|active30&sort=created|last_sign_in|spend|last_purchase
//                       &dir=asc|desc&page=1&per_page=25
//     → { users: [{ id, email, created_at, last_sign_in_at, provider, reports, transcripts, lists, purchase_count,
//                   refunded_count, total_spend, currency, locales_bought, first_purchase_at, last_purchase_at,
//                   guest, source }], total, page, per_page, pages, truncated }
//   GET /api/admin-users?id=<uuid>
//     → { user, purchases, leads, waitlist, topic_requests, crm, messages, subscriptions, activity }   (audited)
//
// No write actions (no ban, delete, impersonate).
// ============================================================
import { adminOrReply } from './_lib/admin-auth.js';
import { logAudit } from './_lib/audit.js';
import { loadAccounts, listAccounts, FILTERS, rows, sourceOf, providerOf, ilikeEmail } from './_lib/admin-users-data.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cors(res) {
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'private, no-store');
}

/** First attribution found for these emails on a sign-up form (leads / waitlist / topic requests). */
async function formSources(emails) {
  const out = new Map();
  if (!emails.length) return out;
  const list = encodeURIComponent('(' + emails.map(e => '"' + e.replace(/["\\]/g, '') + '"').join(',') + ')');
  const sets = await Promise.all(['waitlist', 'leads', 'topic_requests'].map(t =>
    rows(`${t}?select=email,attribution,created_at&attribution=not.is.null&email=in.${list}&order=created_at.asc&limit=500`)));
  for (const r of sets.flat()) {
    const k = String(r.email || '').toLowerCase();
    if (!out.has(k) && sourceOf(r.attribution)) out.set(k, sourceOf(r.attribution));
  }
  return out;
}

async function detail(id, res, me, req) {
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    headers: { apikey: process.env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}` }
  });
  if (r.status === 404) return res.status(404).json({ error: 'not_found' });
  if (!r.ok) return res.status(502).json({ error: 'auth_lookup_failed' });
  const u = await r.json();
  const email = String(u.email || '').toLowerCase();
  const e = email ? ilikeEmail(email) : null;
  const byEmail = t => e ? rows(`${t}&email=ilike.${e}&order=created_at.desc&limit=50`) : Promise.resolve([]);
  const [rep, tr, li, leads, waitlist, requests, crm, messages, subs] = await Promise.all([
    rows(`purchases?select=id,slug,locale,amount,currency,status,created_at,guest,licence&user_id=eq.${id}&order=created_at.desc&limit=100`,
         `purchases?select=id,slug,locale,amount,currency,status,created_at&user_id=eq.${id}&order=created_at.desc&limit=100`),
    rows(`transcript_purchases?select=id,slug,amount,currency,status,created_at,guest,licence&user_id=eq.${id}&order=created_at.desc&limit=100`,
         `transcript_purchases?select=id,slug,amount,currency,status,created_at&user_id=eq.${id}&order=created_at.desc&limit=100`),
    rows(`list_purchases?select=id,slug,amount,currency,status,created_at,guest,licence&user_id=eq.${id}&order=created_at.desc&limit=100`,
         `list_purchases?select=id,slug,amount,currency,status,created_at&user_id=eq.${id}&order=created_at.desc&limit=100`),
    byEmail('leads?select=id,name,company,status,created_at,attribution'),
    byEmail('waitlist?select=id,plan,status,created_at,attribution'),
    byEmail('topic_requests?select=id,keyword,topic_id,created_at,attribution'),
    e ? rows(`crm_contacts?select=stage,note,follow_up_at,updated_at&email=eq.${encodeURIComponent(email)}&limit=1`) : [],
    e ? rows(`crm_messages?select=subject,sent_at,ok&email=eq.${encodeURIComponent(email)}&order=sent_at.desc&limit=20`) : [],
    rows(`subscriptions?select=plan,status,created_at&user_id=eq.${id}&order=created_at.desc&limit=10`)
  ]);
  const tag = (list, kind) => list.map(p => ({ ...p, kind }));
  const purchases = [...tag(rep, 'report'), ...tag(tr, 'transcript'), ...tag(li, 'list')].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const attrs = [...leads, ...waitlist, ...requests].map(x => x.attribution).filter(Boolean);
  const activity = [
    { at: u.created_at, what: 'Account created' },
    u.last_sign_in_at && { at: u.last_sign_in_at, what: 'Last sign-in' },
    ...purchases.map(p => ({ at: p.created_at, what: `${p.status === 'refunded' ? 'Refunded' : 'Bought'} ${p.kind}: ${p.slug || ''}`.trim() })),
    ...leads.map(x => ({ at: x.created_at, what: 'Lead form' })),
    ...waitlist.map(x => ({ at: x.created_at, what: `Waitlist (${x.plan})` })),
    ...requests.map(x => ({ at: x.created_at, what: `Topic request: ${x.keyword || 'a topic'}` })),
    ...messages.map(x => ({ at: x.sent_at, what: `Email sent: ${x.subject}` }))
  ].filter(Boolean).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
  logAudit({ actor: me.email, action: 'other', resourceType: 'user', resourceId: id, resourceLabel: email || id, req });
  const clean = ({ attribution, ...rest }) => ({ ...rest, source: sourceOf(attribution) });
  return res.status(200).json({
    user: { id: u.id, email: u.email || null, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at || null,
            confirmed_at: u.email_confirmed_at || u.confirmed_at || null, provider: providerOf(u) },
    purchases, leads: leads.map(clean), waitlist: waitlist.map(clean), topic_requests: requests.map(clean),
    crm: crm[0] || null, messages, subscriptions: subs, source: sourceOf(attrs[0]) || null, activity
  });
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET')     { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const me = await adminOrReply(req, res);
  if (!me) return;

  try {
    const q = new URL(req.url, 'https://x').searchParams;
    if (q.get('id')) {
      if (!UUID.test(q.get('id'))) return res.status(400).json({ error: 'bad_id' });
      return await detail(q.get('id').toLowerCase(), res, me, req);
    }
    const { accounts, truncated } = await loadAccounts();
    const filter = FILTERS.has(q.get('filter')) ? q.get('filter') : 'all';
    const sort = q.get('sort') || (filter === 'buyers' ? 'last_purchase' : 'created');
    const out = listAccounts(accounts, {
      q: (q.get('q') || '').slice(0, 100), filter, sort, dir: q.get('dir') === 'asc' ? 'asc' : 'desc',
      page: q.get('page'), perPage: q.get('per_page')
    });
    const need = out.users.filter(u => !u.source && u.email).map(u => u.email.toLowerCase());
    const fs = await formSources([...new Set(need)]);
    out.users = out.users.map(u => ({ ...u, source: u.source || fs.get((u.email || '').toLowerCase()) || null }));
    res.status(200).json({ ...out, truncated, filter, sort });
  } catch (err) {
    console.error('[admin-users] error:', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
