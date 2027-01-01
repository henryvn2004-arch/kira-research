// ============================================================
// KIRA RESEARCH — api/library-content.js
// JWT-gated full content delivery.
//
//   GET /api/library-content?slug=X&locale=Y
//   Authorization: Bearer <supabase-jwt>
//   → { full_content, pdf_url, title, eyebrow, toc, locale, ... }
//
// 401 if unauthenticated · 402 if neither purchased nor subscribed · 404 if report missing.
// A Month subscriber gets the full content with pdf_url null and pdf { used, limit } (PDFs: /api/library-pdf).
// `exhibits` = number of exhibits with downloadable data (/api/library-exhibits), 0 if none.
// Tracks each successful delivery in `downloads` so we can show access
// counts to owners.
// ============================================================

import { resolvePdfUrl, downloadNameFor, nameParts, dataFilePath, DATA_BUCKET } from './_lib/report-pdf.js';
import { guestOwns } from './_lib/guest-access.js';
import { activeSubscription, pdfUsage } from './_lib/subscription.js';

const SUPABASE_URL         = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

async function sb(path, method = 'GET', body = null) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      'apikey':        SUPABASE_SERVICE_KEY,
      'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
      'Content-Type':  'application/json',
      'Prefer':        method === 'POST' ? 'return=minimal' : ''
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function verifyBearer(req) {
  const auth = req.headers['authorization'] || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${m[1]}` }
  });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? { id: u.id, email: (u.email || '').toLowerCase() } : null;
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'private, no-store');
}

const LOCALES = new Set(['en', 'ja', 'ko', 'zh', 'tw']);

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET')     { res.status(405).json({ error: 'method_not_allowed' }); return; }

  // 1) Inputs.
  const url    = new URL(req.url, `https://${req.headers.host || 'x'}`);
  const slug   = url.searchParams.get('slug');
  const locale = LOCALES.has(url.searchParams.get('locale')) ? url.searchParams.get('locale') : 'en';
  if (!slug || !/^[a-z0-9][a-z0-9-]+$/.test(slug)) {
    res.status(400).json({ error: 'bad_slug' });
    return;
  }

  // 2) Auth: a signed-in reader, or a guest buyer holding the purchase-scoped token for THIS report.
  const user = await verifyBearer(req);
  const guestRow = user ? null : await guestOwns(req, 'report', slug).catch(() => null);
  if (!user && !guestRow) { res.status(401).json({ error: 'unauthenticated' }); return; }

  try {
    // 3) Find the base report.
    //
    // Phase M.3: we do NOT filter by status here. Buyers who already paid
    // should keep accessing their purchased content even if the report is
    // later retired by an admin (delete-and-regen workflow, content takedown,
    // etc.). The `purchases` check below is the actual access gate. New
    // purchases ARE blocked at /api/library-buy by the published-status
    // filter, and /api/library-list/library-report also hide retired rows,
    // so retired reports become invisible to new buyers but still readable
    // by existing ones.
    const baseRows = await sb(
      `living_reports?slug=eq.${encodeURIComponent(slug)}` +
      `&select=id,slug,code,country,industry,segment,year,pages,price,status&limit=1`
    );
    const base = Array.isArray(baseRows) ? baseRows[0] : null;
    if (!base) { res.status(404).json({ error: 'report_not_found' }); return; }

    // 4) Verify purchase. We accept "owned in any locale" — re-buying just for
    //    a language switch would be hostile UX given the same research.
    const purchases = guestRow ? [guestRow] : await sb(
      `purchases?user_id=eq.${user.id}` +
      `&slug=eq.${encodeURIComponent(slug)}` +
      `&status=eq.completed&select=locale,created_at&limit=1`
    );
    // A Month subscriber reads everything online; their PDFs are counted by /api/library-pdf.
    let viaSubscription = false;
    let pdfInfo = null;
    if (!Array.isArray(purchases) || !purchases.length) {
      const sub = await activeSubscription(user.id);
      if (!sub) {
        res.status(402).json({ error: 'not_purchased' });
        return;
      }
      viaSubscription = true;
      const usage = await pdfUsage(user.id, sub);
      pdfInfo = { via: 'subscription', used: usage.used, limit: usage.limit };
    }

    // 5) Load translation for the requested locale (with EN fallback).
    const tRows = await sb(
      `report_translations?report_id=eq.${base.id}` +
      `&locale=eq.${locale}&status=eq.published&select=*&limit=1`
    );
    let translation = Array.isArray(tRows) ? tRows[0] : null;
    let effectiveLocale = locale;
    let isFallback = false;
    if (!translation && locale !== 'en') {
      const enRows = await sb(
        `report_translations?report_id=eq.${base.id}` +
        `&locale=eq.en&status=eq.published&select=*&limit=1`
      );
      translation = Array.isArray(enRows) ? enRows[0] : null;
      effectiveLocale = 'en';
      isFallback = !!translation;
    }
    if (!translation) {
      res.status(404).json({ error: 'translation_missing' });
      return;
    }

    // 6) Best-effort download tracking. Failures here must not block delivery.
    try {
      await sb('downloads', 'POST', {
        user_id:        user.id,
        report_id:      base.id,
        locale:         effectiveLocale,
        slug:           base.slug,
        delivered_at:   new Date().toISOString(),
        ua:             (req.headers['user-agent'] || '').slice(0, 500)
      });
    } catch {
      // Swallow — downloads table is optional infrastructure.
    }

    // How many exhibits have downloadable data (S12). 0 for reports made before it; never blocks delivery.
    let exhibitCount = 0;
    try {
      const ex = await sb(`report_exhibits?report_id=eq.${base.id}&select=exhibit_count&limit=1`);
      exhibitCount = (Array.isArray(ex) && ex[0] && ex[0].exhibit_count) || 0;
    } catch { /* table missing or unreachable: no download buttons */ }

    // Buyers get a short-lived signed URL when pdf_url is a storage path (external URLs pass through;
    // null on failure so the UI shows the "PDF is being prepared" state). Subscribers do not get the link
    // here: their PDF goes through /api/library-pdf, which counts it against the monthly allowance.
    const downloadName = downloadNameFor(await nameParts(base.id, effectiveLocale), effectiveLocale);
    const signedPdfUrl = viaSubscription ? null : await resolvePdfUrl(translation.pdf_url, downloadName);

    const dataFileUrl = translation.preview && translation.preview.data_file
      ? await resolvePdfUrl(dataFilePath(base.id, effectiveLocale), downloadNameFor(await nameParts(base.id, effectiveLocale), effectiveLocale, 'xlsx'), DATA_BUCKET) : null;

    res.status(200).json({
      slug:           base.slug,
      country:        base.country,
      industry:       base.industry,
      year:           base.year,
      pages:          base.pages,
      price:          base.price,

      locale:         effectiveLocale,
      isFallback,

      title:          translation.title,
      eyebrow:        translation.eyebrow,
      preview:        translation.preview,
      toc:            translation.toc,
      full_content:   translation.full_content,
      pdf_url:        signedPdfUrl,
      data_file_url:  dataFileUrl,
      pdf:            pdfInfo,
      exhibits:       exhibitCount,

      ownedLocale:    viaSubscription ? null : purchases[0].locale,
      purchasedAt:    viaSubscription ? null : purchases[0].created_at,
      viaSubscription
    });
  } catch (err) {
    console.error('[library-content] error:', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
