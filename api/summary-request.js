// ============================================================
// KIRA RESEARCH — api/summary-request.js
// "Email me the free summary (PDF)" on locked report pages (owner 2026-12-15, workplan item 5; migration 086).
// A reader who reaches a locked page can leave an email; we mail one link to a PDF of the free preview pages
// (executive summary + proof pages, api/_lib/summary-pdf.js). No account, no newsletter: one email per request.
// Switch `summary.pdf_enabled` (default off) in /en/admin/config.
//
//   POST /api/summary-request              { email, slug, locale?, hp, attr? } → { ok: true }
//   GET  /api/summary-request?t=<token>    → 302 to a 10-minute link to the PDF (made on the first click)
//
// Caps like the other forms: 3 requests per address per 24 h, 10 per IP per hour (a capped request is a silent
// success). A link works for 14 days and 20 downloads.
// ============================================================
import { randomBytes } from 'node:crypto';
import { getConfig } from './_lib/config.js';
import { cleanAttr } from './_lib/attribution.js';
import { formLimited } from './_lib/form-limit.js';
import { normLocale } from './_lib/email-i18n.js';
import { sb } from './_lib/seq-data.js';
import { summarySource, summaryLink } from './_lib/summary-pdf.js';
import { sendSummaryPdf } from './_lib/email-nurture.js';


const APP_URL = process.env.APP_URL || 'https://kiraresearch.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINK_DAYS = 14, LINK_MAX_DOWNLOADS = 20;

const page = (msg) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>KIRA RESEARCH</title><body style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:480px;margin:15vh auto;padding:0 24px;line-height:1.55"><p style="font-size:13px;letter-spacing:.08em;color:#666">KIRA RESEARCH</p>${msg}</body>`;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const url = new URL(req.url, 'https://x');

  // ---- the link in the email ----
  if (req.method === 'GET') {
    const t = String(url.searchParams.get('t') || '');
    if (!/^[a-f0-9]{32,64}$/.test(t)) return res.status(400).send(page('<p>This link is not valid.</p>'));
    try {
      const row = (await sb(`summary_requests?token=eq.${t}&select=id,slug,locale,created_at,downloads,first_download_at&limit=1`))[0];
      if (!row) return res.status(404).send(page('<p>This link is not valid.</p>'));
      const reportUrl = `${APP_URL}/${normLocale(row.locale)}/reports/${row.slug}`;
      const expired = Date.now() - new Date(row.created_at).getTime() > LINK_DAYS * 864e5 || row.downloads >= LINK_MAX_DOWNLOADS;
      if (expired) return res.status(410).send(page(`<p>This link has expired. You can ask for a new one on <a href="${reportUrl}">the report page</a>.</p>`));
      const src = await summarySource(row.slug, normLocale(row.locale));
      const link = src && await summaryLink(src);
      if (!link) return res.status(503).send(page(`<p>The summary could not be prepared just now. Please try the link again in a few minutes, or read the free pages on <a href="${reportUrl}">the report page</a>.</p>`));
      await sb(`summary_requests?id=eq.${row.id}`, 'PATCH', { downloads: (row.downloads || 0) + 1, ...(row.first_download_at ? {} : { first_download_at: new Date().toISOString() }) }, 'return=minimal').catch(() => {});
      return res.redirect(302, link);
    } catch (err) {
      console.error('[summary-request] link failed:', err.message);
      return res.status(500).send(page('<p>Something went wrong. Please try the link again in a few minutes.</p>'));
    }
  }

  // ---- the form ----
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); } catch { return res.status(400).json({ error: 'invalid_json' }); }
  if (!body || typeof body !== 'object') body = {};
  if (body.hp && String(body.hp).trim() !== '') return res.status(200).json({ ok: true });   // honeypot
  if (!(await getConfig('summary.pdf_enabled'))) return res.status(503).json({ error: 'paused' });

  const email = String(body.email || '').trim().toLowerCase().slice(0, 200);
  const locale = normLocale(String(body.locale || ''));
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'email_invalid' });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;

  try {
    const src = await summarySource(String(body.slug || ''), locale);
    if (!src) return res.status(404).json({ error: 'not_found' });
    if (await formLimited('summary_requests', { ip, email })) return res.status(200).json({ ok: true });
    const token = randomBytes(24).toString('hex');
    const ins = await sb('summary_requests', 'POST', { email, slug: src.report.slug, report_id: src.report.id, locale, token,
      ip_address: ip, attribution: cleanAttr(body.attr) }, 'return=representation');
    const row = Array.isArray(ins) ? ins[0] : ins;
    const ok = await sendSummaryPdf({ to: email, loc: locale, title: src.title,
      pdfUrl: `${APP_URL}/api/summary-request?t=${token}`, reportUrl: `${APP_URL}/${locale}/reports/${src.report.slug}` });
    if (ok && row) await sb(`summary_requests?id=eq.${row.id}`, 'PATCH', { sent_at: new Date().toISOString() }, 'return=minimal').catch(() => {});
    if (!ok) return res.status(502).json({ error: 'send_failed' });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[summary-request] error:', err.message);
    return res.status(500).json({ error: 'server_error' });
  }
}
