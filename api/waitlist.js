// ============================================================
// KIRA RESEARCH — api/waitlist.js
// Subscription-library waitlist sign-up (Sprint S5). Nothing is charged.
//
// POST /api/waitlist with JSON body:
//   { email, name?, company?, role?, plan?, locale?, source?, hp }
// → { ok: true }
//
//   plan    report | month | annual | not-sure (default not-sure; legacy 'week' still accepted)
//   locale  en | ja | ko | zh                  (default en)
//
// Honeypot field `hp` should be empty; bots filling it get a fake success.
// One row per email (case-insensitive, migration 025). A repeat sign-up is
// treated as a silent success and changes nothing (unauthenticated callers must not edit rows).
// Response never says whether the email was already on the list. Capped per IP / per email.
// ============================================================

import { sendWaitlistNotification } from './_lib/email.js';
import { cleanAttr } from './_lib/attribution.js';
import { formLimited } from './_lib/form-limit.js';
import { LICENCE_KEYS } from './_lib/licence.js';

const SUPABASE_URL         = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

// ── Supabase REST helper ───────────────────────────────────
// Returns { status, data } instead of throwing on 409 so the caller can
// branch on the unique-email conflict.
async function supabase(path, method = 'GET', body = null) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      'apikey': SUPABASE_SERVICE_KEY,
      'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=minimal'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 409) return { status: 409, data: null };
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Supabase ${res.status}: ${err}`);
  }
  return { status: res.status, data: null };
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

// ── Validation ─────────────────────────────────────────────
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOCALES  = new Set(['en', 'ja', 'ko', 'zh', 'tw']);
const PLANS    = new Set(['report', 'week', 'month', 'annual', 'not-sure']);

function pick(val, allowed, fallback) {
  return allowed.has(val) ? val : fallback;
}

function clean(s, max = 500) {
  return (typeof s === 'string' ? s : '').trim().slice(0, max);
}

// ── Handler ────────────────────────────────────────────────
export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST')    { res.status(405).json({ error: 'method_not_allowed' }); return; }

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  } catch {
    res.status(400).json({ error: 'invalid_json' });
    return;
  }
  if (!body || typeof body !== 'object') body = {};

  // Honeypot — bots fill this; humans don't. Pretend success.
  if (body.hp && String(body.hp).trim() !== '') {
    res.status(200).json({ ok: true });
    return;
  }

  const email   = clean(body.email, 200).toLowerCase();
  const name    = clean(body.name, 120);
  const company = clean(body.company, 200);
  const role    = clean(body.role, 200);
  const plan    = pick(clean(body.plan, 20).toLowerCase(),  PLANS,   'not-sure');
  const locale  = pick(clean(body.locale, 8).toLowerCase(), LOCALES, 'en');
  const source  = clean(body.source, 60).replace(/[^a-z0-9_-]/gi, '') || 'pricing';
  // Report asked for (and licence): own table, because `waitlist` holds one row per email (migration 087).
  const report     = clean(body.report, 60).replace(/[^a-z0-9_-]/gi, '');
  const reportSlug = clean(body.report_slug, 120).replace(/[^a-z0-9_-]/gi, '');
  const licence    = LICENCE_KEYS.includes(body.licence) ? body.licence : null;

  if (!EMAIL_RE.test(email)) { res.status(400).json({ error: 'email_invalid' }); return; }

  // Best-effort meta (Vercel sets these).
  const ipRaw   = req.headers['x-forwarded-for'] || '';
  const ip      = String(ipRaw).split(',')[0].trim() || null;
  const ua      = clean(req.headers['user-agent'] || '', 500);
  const referer = clean(req.headers['referer'] || '', 500);

  if (await formLimited('waitlist', { ip, email })) { res.status(429).json({ error: 'rate_limited' }); return; }

  const row = {
    email,
    name:    name    || null,
    company: company || null,
    role:    role    || null,
    plan,
    locale,
    source,
    ip_address: ip,
    user_agent: ua || null,
    referer:    referer || null,
    status:     'new'
  };
  const attribution = cleanAttr(body.attr);
  if (attribution) row.attribution = attribution;

  try {
    const ins = await supabase('waitlist', 'POST', row);

    // Ask for a report / licence: kept per (email, report); a repeat is ignored (409). Never fails the sign-up.
    if (report || licence) {
      try {
        await supabase('waitlist_reports', 'POST', { email, report_code: report || reportSlug || '', report_slug: reportSlug || null, licence, locale, source, ...(attribution ? { attribution } : {}) });
      } catch (e) { console.error('[waitlist] report row failed:', e.message); }
    }

    // Already on the list: stay silent. An unauthenticated repeat must not overwrite someone's
    // plan/name/company/role, nor re-send an admin email (security audit H5/L7).
    if (ins.status === 409) { res.status(200).json({ ok: true }); return; }

    // Awaited: a send left running after the response can be cut off.
    // A failure never fails the sign-up.
    await sendWaitlistNotification({ ...row, repeat: false }).catch(e =>
      console.error('[waitlist] notify threw despite absorber:', e.message)
    );

    res.status(200).json({ ok: true });
  } catch (err) {
    // Never leak Supabase error detail to the client.
    console.error('[waitlist] write failed:', err.message);
    res.status(500).json({ error: 'insert_failed' });
  }
}
