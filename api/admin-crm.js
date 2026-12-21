// ============================================================
// KIRA RESEARCH — api/admin-crm.js
// CRM for /en/admin/crm: one row per person (lower-case email), built at read time from
//   leads · waitlist · topic_requests ("email me when ready") · moves_alerts ("email me new moves", D7)
//   · purchases (+ auth.users for the buyer's email)
// plus what the owner decides, kept in crm_contacts (migration 045): stage, note, follow-up date.
// Nothing is copied between tables, so the people list can never drift from the source tables.
//
//   GET   /api/admin-crm                       → { people: [...], counts }
//   PATCH /api/admin-crm   body { email, stage?, note?, follow_up_at? }   (follow_up_at '' clears it)
//   POST  /api/admin-crm   body { email, subject, body }   one email to ONE person already in the list,
//                          Reply-To = the admin; kept in crm_messages (migration 039); max 30 sent per 24 h
// Auth: Bearer <supabase-jwt>, email in ADMIN_EMAILS.
// ============================================================

import { logAudit } from './_lib/audit.js';
import { sendCrmMessage } from './_lib/email.js';

const SUPABASE_URL         = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const ADMIN_EMAILS         = (process.env.ADMIN_EMAILS || '')
  .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

const STAGES = new Set(['open', 'talking', 'won', 'lost']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAILY_SEND_CAP = 30;
const H = () => ({ apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`, 'Content-Type': 'application/json' });

async function verifyBearer(req) {
  const m = (req.headers['authorization'] || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${m[1]}` } });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.email ? { id: u.id, email: u.email.toLowerCase() } : null;
  } catch (_) { return null; }
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Methods', 'GET,PATCH,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

async function rest(path, opts = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...H(), ...(opts.headers || {}) }, cache: 'no-store' });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const text = await r.text();                      // inserts with return=minimal answer 201 and an empty body
  return text ? JSON.parse(text) : null;
}

async function userEmails() {
  const out = new Map();
  for (let page = 1; page <= 20; page++) {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=50`, { headers: H() });
    if (!r.ok) break;
    const users = ((await r.json().catch(() => ({}))).users) || [];
    for (const u of users) if (u.email) out.set(u.id, u.email.toLowerCase());
    if (users.length < 50) break;
  }
  return out;
}

const iso = (v) => (v ? new Date(v).toISOString() : null);

async function buildPeople() {
  const [leads, waitlist, wlReports, requests, purchases, contacts, emails, sentMail, alerts] = await Promise.all([
    rest('leads?select=email,name,company,role,created_at,locale,tier,brief,status&order=created_at.desc&limit=500'),
    rest('waitlist?select=email,name,company,role,created_at,locale,plan,status&order=created_at.desc&limit=500'),
    rest('waitlist_reports?select=email,report_code,licence,created_at&order=created_at.desc&limit=1000').catch(() => []),
    rest('topic_requests?select=email,created_at,locale,keyword,notified_at&order=created_at.desc&limit=1000'),
    rest('purchases?select=user_id,slug,amount,currency,status,created_at,captured_at,locale&status=eq.completed&order=created_at.desc&limit=500'),
    rest('crm_contacts?select=*&limit=2000'),
    userEmails(),
    rest('crm_messages?select=email,subject,body,sent_at&ok=eq.true&order=sent_at.desc&limit=1000').catch(() => []),
    rest('moves_alerts?select=email,host_country,investor_country,locale,status,created_at&order=created_at.desc&limit=1000').catch(() => [])
  ]);

  const people = new Map();
  const get = (email) => {
    const key = String(email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(key)) return null;
    if (!people.has(key)) people.set(key, { email: key, name: null, company: null, role: null, locale: null, events: [], spend: 0, currency: null, first_seen: null, last_seen: null });
    return people.get(key);
  };
  const touch = (p, at, ev) => {
    p.events.push({ ...ev, at: iso(at) });
    const t = new Date(at).getTime();
    if (!p.first_seen || t < new Date(p.first_seen).getTime()) p.first_seen = iso(at);
    if (!p.last_seen || t > new Date(p.last_seen).getTime()) p.last_seen = iso(at);
  };
  const fill = (p, row) => {
    for (const k of ['name', 'company', 'role']) if (!p[k] && row[k]) p[k] = row[k];
    if (!p.locale && row.locale) p.locale = row.locale;
  };

  for (const l of leads) { const p = get(l.email); if (!p) continue; fill(p, l); touch(p, l.created_at, { type: 'lead', text: `Sent a request (${l.tier})`, detail: l.brief || '' }); }
  for (const w of waitlist) { const p = get(w.email); if (!p) continue; fill(p, w); touch(p, w.created_at, { type: 'waitlist', text: `Joined the waitlist (${w.plan})` }); }
  for (const r of wlReports) { const p = get(r.email); if (!p) continue; touch(p, r.created_at, { type: 'waitlist', text: `Asked to be told when buying opens${r.report_code ? ': ' + r.report_code : ''}${r.licence ? ' (' + r.licence + ' licence)' : ''}` }); }
  for (const t of requests) { const p = get(t.email); if (!p) continue; fill(p, t); touch(p, t.created_at, { type: 'request', text: `Asked to be emailed when ready: ${t.keyword || 'a topic'}`, detail: t.notified_at ? 'Notified ' + t.notified_at.slice(0, 10) : '' }); }
  for (const a of alerts) {
    const p = get(a.email); if (!p) continue; fill(p, a);
    const what = `${a.investor_country || 'all investors'} → ${a.host_country || 'all markets'}`;
    touch(p, a.created_at, { type: 'alert', text: `Asked for new company moves: ${what}`, detail: a.status === 'active' ? 'Confirmed' : a.status === 'pending' ? 'Not confirmed yet' : 'Unsubscribed' });
  }
  const unattributed = { count: 0, amount: 0 };
  for (const b of purchases) {
    const p = get(emails.get(b.user_id));
    if (!p) { unattributed.count++; unattributed.amount += Number(b.amount || 0); continue; }  // no account / email behind this payment
    fill(p, b); p.spend += Number(b.amount || 0); p.currency = b.currency || p.currency;
    touch(p, b.captured_at || b.created_at, { type: 'purchase', text: `Bought ${b.slug} (${b.currency || 'USD'} ${Number(b.amount || 0).toFixed(2)})` });
  }

  // What the owner already sent: shown in the history, but it is not the person's own activity,
  // so it neither creates a person nor moves first/last seen.
  for (const m of sentMail) {
    const p = people.get(String(m.email).toLowerCase());
    if (p) p.events.push({ type: 'email_out', text: `You emailed: ${m.subject}`, detail: m.body, at: iso(m.sent_at) });
  }

  const meta = new Map(contacts.map(c => [c.email, c]));
  // A person the owner has already noted stays in the list even if the source rows were removed.
  for (const c of contacts) get(c.email);

  const out = [];
  for (const p of people.values()) {
    const c = meta.get(p.email) || {};
    const bought = p.events.some(e => e.type === 'purchase');
    p.events.sort((a, b) => (a.at < b.at ? 1 : -1));
    const kinds = [...new Set(p.events.filter(e => e.type !== 'email_out').map(e => e.type))];
    out.push({
      ...p,
      spend: Math.round(p.spend * 100) / 100,
      kinds,
      stage: c.stage || (bought ? 'won' : 'open'),
      note: c.note || '',
      follow_up_at: c.follow_up_at || null
    });
  }
  out.sort((a, b) => (a.last_seen < b.last_seen ? 1 : -1));
  return { people: out, unattributed };
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }

  const user = await verifyBearer(req);
  if (!user)                              { res.status(401).json({ error: 'unauthenticated' }); return; }
  if (ADMIN_EMAILS.length === 0)          { res.status(500).json({ error: 'admin_not_configured' }); return; }
  if (!ADMIN_EMAILS.includes(user.email)) { res.status(403).json({ error: 'not_admin' }); return; }

  try {
    if (req.method === 'GET') {
      const { people, unattributed } = await buildPeople();
      const today = new Date().toISOString().slice(0, 10);
      const counts = {
        total: people.length,
        buyers: people.filter(p => p.kinds.includes('purchase')).length,
        talking: people.filter(p => p.stage === 'talking').length,
        due: people.filter(p => p.follow_up_at && p.follow_up_at <= today && p.stage !== 'won' && p.stage !== 'lost').length
      };
      res.status(200).json({ people, counts, today, unattributed });
      return;
    }

    if (req.method === 'PATCH') {
      let body;
      try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); }
      catch (_) { res.status(400).json({ error: 'invalid_json' }); return; }

      const email = String(body.email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email)) { res.status(400).json({ error: 'email_required' }); return; }

      const row = { email };
      if (body.stage !== undefined) {
        if (!STAGES.has(body.stage)) { res.status(400).json({ error: 'bad_stage' }); return; }
        row.stage = body.stage;
      }
      if (body.note !== undefined) row.note = String(body.note).slice(0, 2000);
      if (body.follow_up_at !== undefined) {
        if (body.follow_up_at === '' || body.follow_up_at === null) row.follow_up_at = null;
        else if (/^\d{4}-\d{2}-\d{2}$/.test(body.follow_up_at)) row.follow_up_at = body.follow_up_at;
        else { res.status(400).json({ error: 'bad_date' }); return; }
      }
      if (Object.keys(row).length === 1) { res.status(400).json({ error: 'no_fields' }); return; }

      const saved = await rest('crm_contacts?on_conflict=email', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(row)
      });
      logAudit({ actor: user.email, action: 'update', resourceType: 'crm_contact', resourceId: email, resourceLabel: Object.keys(row).filter(k => k !== 'email').join(', '), req });
      res.status(200).json({ ok: true, contact: Array.isArray(saved) ? saved[0] : saved });
      return;
    }

    if (req.method === 'POST') {
      let body;
      try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); }
      catch (_) { res.status(400).json({ error: 'invalid_json' }); return; }

      const email = String(body.email || '').trim().toLowerCase();
      const subject = String(body.subject || '').replace(/\s+/g, ' ').trim();
      const text = String(body.body || '').replace(/\r\n/g, '\n').trim();
      if (!EMAIL_RE.test(email)) { res.status(400).json({ error: 'email_required' }); return; }
      if (!subject || subject.length > 150) { res.status(400).json({ error: 'bad_subject' }); return; }
      if (!text || text.length > 5000) { res.status(400).json({ error: 'bad_body' }); return; }

      // Only people who already contacted us (or bought): this is a reply tool, not a way to email strangers.
      const { people } = await buildPeople();
      if (!people.some(p => p.email === email)) { res.status(404).json({ error: 'not_in_crm' }); return; }

      const since = new Date(Date.now() - 864e5).toISOString();
      const cr = await fetch(`${SUPABASE_URL}/rest/v1/crm_messages?select=id&ok=eq.true&sent_at=gte.${encodeURIComponent(since)}`, {
        method: 'HEAD', headers: { ...H(), Prefer: 'count=exact' }, cache: 'no-store' });
      const sentToday = parseInt((cr.headers.get('content-range') || '').split('/')[1], 10) || 0;
      if (sentToday >= DAILY_SEND_CAP) { res.status(429).json({ error: 'daily_limit', limit: DAILY_SEND_CAP }); return; }

      const ok = await sendCrmMessage({ to: email, subject, text, replyTo: user.email });
      await rest('crm_messages', { method: 'POST', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ email, subject, body: text, sent_by: user.email, ok }) }).catch(e => console.error('[admin-crm] log failed:', e.message));
      if (!ok) { res.status(502).json({ error: 'send_failed' }); return; }
      logAudit({ actor: user.email, action: 'other', resourceType: 'crm_email', resourceId: email, resourceLabel: subject, req });
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'method_not_allowed' });
  } catch (err) {
    console.error('[admin-crm] error:', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
