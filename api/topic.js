// ============================================================
// KIRA RESEARCH — api/topic.js
// Public. Everything the "coming soon" page shows for one topic.
//
// GET /api/topic?slug=2027-vn-modern-retail-convenience-stores-market-assessment[&locale=ja|ko|zh]
//   → 200 { slug, title, buyer_question, questions[], country, country_code, industry,
//           competency, year, kind, state }
//   → 200 { published: '<report slug>' }   the report exists now — page redirects
//   → 404 { error: 'not_found' }
//
//   state     scoping | approved | in_production
//             proposed and requested (a reader-created topic nobody has reviewed)
//             and any status not listed here read as scoping.
//   eta       { date: 'YYYY-MM-DD', days } the date we promise if the reader asks for it now
//             (S18, api/_lib/eta.js): today + ondemand.target_days, or later when other requested
//             reports are ahead. null when it can not be worked out.
//   index     true only for the SEO test pages (topics.signals.seo_test, S20): the English page may be
//             indexed and sits in sitemap-en.xml. Everything else stays noindex.
//   hook      the one-line hook question (topics.signals.hook), used for the page description.
//   price     USD price range of reports on sale now ("31–78", read from the data; price follows pages and charts), or null while checkout is off
//             (config checkout.single_report_enabled, S19).
//   planned   [{ title, pages: [title, ...] }] the planned contents (topics.signals.planned, written
//             before any research and checked by scripts/check-planned-contents.mjs), or null.
// ============================================================

import { topicEta } from './_lib/eta.js';
import { getConfig } from './_lib/config.js';
import { REPORT_PRICE_MIN, REPORT_PRICE_MAX } from './_lib/pricing.js';
import { plannedOf } from './_lib/planned.js';
import { industryLabel } from './_lib/industry-i18n.js';

const SUPABASE_URL         = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

async function sb(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` }
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}

// "from-to" of the prices on sale now, read from the data (a report's price follows its pages and charts).
async function publishedPriceRange() {
  try {
    const [lo] = await sb('living_reports?status=eq.published&price=gt.0&select=price&order=price.asc&limit=1');
    const [hi] = await sb('living_reports?status=eq.published&price=gt.0&select=price&order=price.desc&limit=1');
    if (lo && hi) return lo.price === hi.price ? `${lo.price}` : `${lo.price}–${hi.price}`;
  } catch (_e) { /* fall back to the rule's bounds */ }
  return `${REPORT_PRICE_MIN}–${REPORT_PRICE_MAX}`;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });

  const slug = String((req.query || {}).slug || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{2,160}$/.test(slug)) return res.status(404).json({ error: 'not_found' });

  try {
    const rows = await sb(
      `topics?slug=eq.${encodeURIComponent(slug)}&status=neq.rejected&limit=1` +
      '&select=id,slug,kind,year,title,buyer_question,questions,status,report_id,signals,' +
      'country:tax_countries(code,name),industry:tax_industries(name),competency:tax_competencies(label)'
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found' });
    const t = rows[0];

    if (t.report_id) {
      const rep = await sb(`living_reports?id=eq.${t.report_id}&status=eq.published&select=slug&limit=1`);
      if (rep.length) {
        res.setHeader('Cache-Control', 'public, s-maxage=300');
        return res.status(200).json({ published: rep[0].slug });
      }
    }

    const eta = await topicEta(t.id);
    const purchase = await getConfig('checkout.single_report_enabled');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({
      eta: eta ? { date: eta.date, days: eta.days } : null,
      price: purchase ? await publishedPriceRange() : null,
      index: !!(t.signals && t.signals.seo_test === true),
      hook: (t.signals && typeof t.signals.hook === 'string') ? t.signals.hook : null,
      planned: plannedOf(t.signals),
      slug: t.slug, title: t.title, buyer_question: t.buyer_question,
      questions: Array.isArray(t.questions) ? t.questions : [],
      country: t.country ? t.country.name : null, country_code: t.country ? t.country.code : null,
      industry: t.industry ? t.industry.name : null,
      industryLabel: industryLabel(t.industry && t.industry.name, req.query.locale),   // JA/KO/ZH display name, else null
      competency: t.competency ? t.competency.label : null,
      year: t.year, kind: t.kind,
      state: t.status === 'queued' ? 'in_production' : t.status === 'approved' ? 'approved' : 'scoping'
    });
  } catch (err) {
    console.error('[topic]', err.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ error: 'server_error' });
  }
}
