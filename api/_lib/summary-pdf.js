// ============================================================
// KIRA RESEARCH — api/_lib/summary-pdf.js
// The free summary PDF of a report (owner 2026-12-15, workplan item 5): the same pages as the free preview on the
// report page (executive summary + 1-2 proof pages, chosen by api/_lib/preview-pages.js), printed to PDF. Nothing in
// it is not already free on the page; it is only easier to keep and pass on.
//
// Made on first request and kept in the private 'reports-pdfs' bucket under summary/<report id>/<locale>-<stamp>.pdf,
// where <stamp> is the translation's updated_at, so a refreshed report gets a new file. Printing goes through the
// existing /api/render-pdf (header X-Api-Key = PDF_RENDER_SECRET).
// ============================================================
import { limitPreviewPages } from './preview-slice.js';
import { signStorageUrl, uploadToBucket } from './studio-shared.js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const RENDER_URL = process.env.PDF_RENDER_URL || 'https://kiraresearch.com/api/render-pdf';
const BUCKET = 'reports-pdfs';
const HTML_BUCKET = 'reports-html';
const LINK_TTL_SEC = 600;

const H = () => ({ apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` });

async function sb(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: H() });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}

/** Published report + the translation used for the summary (requested locale, else English), or null. */
export async function summarySource(slug, locale) {
  if (!/^[a-z0-9][a-z0-9-]+$/.test(String(slug || ''))) return null;
  const rows = await sb(`living_reports?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=id,slug&limit=1`);
  const report = rows && rows[0];
  if (!report) return null;
  const tt = await sb(`report_translations?report_id=eq.${report.id}&locale=in.(${locale},en)&status=eq.published&select=locale,title,updated_at`);
  const t = (tt || []).find((x) => x.locale === locale) || (tt || []).find((x) => x.locale === 'en');
  if (!t) return null;
  const stamp = new Date(t.updated_at || 0).getTime() || 0;
  return { report, locale: t.locale, title: t.title || slug, path: `summary/${report.id}/${t.locale}-${stamp}.pdf` };
}

export const summaryFileName = (src) =>
  `${String(src.title || src.report.slug).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)} - summary_${src.locale.toUpperCase()}.pdf`;

/** Short-lived download link to the summary file, printing it first when it does not exist yet. Null on failure. */
export async function summaryLink(src) {
  const name = summaryFileName(src);
  let url = await signStorageUrl(BUCKET, src.path, LINK_TTL_SEC, name);
  if (url) return url;

  const obj = await fetch(`${SUPABASE_URL}/storage/v1/object/${HTML_BUCKET}/${src.report.id}/${src.locale}.html`, { headers: H() });
  if (!obj.ok) { console.error('[summary-pdf] no preview html for', src.report.slug, src.locale, obj.status); return null; }
  const html = limitPreviewPages(Buffer.from(await obj.arrayBuffer()).toString('utf8'));
  if (!/class="page/.test(html)) { console.error('[summary-pdf] preview has no pages', src.report.slug); return null; }

  const secret = process.env.PDF_RENDER_SECRET;
  if (!secret) { console.error('[summary-pdf] PDF_RENDER_SECRET not set'); return null; }
  const r = await fetch(RENDER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Api-Key': secret },
    body: JSON.stringify({ html, filename: name }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success || !j.pdf_base64) { console.error('[summary-pdf] render failed', r.status, j.error || ''); return null; }
  const ok = await uploadToBucket(BUCKET, src.path, Buffer.from(j.pdf_base64, 'base64'), 'application/pdf', true);
  if (!ok) return null;
  url = await signStorageUrl(BUCKET, src.path, LINK_TTL_SEC, name);
  return url || null;
}
