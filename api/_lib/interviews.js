// Expert transcripts shown in the library list as "Industry interview" items.
// Used by api/library-list.js only when the page asks with=interviews.
// Transcripts carry a market and a free-text industry but no sector, stage or analysis,
// so a filter on one of those leaves them out.
import { sb } from './transcripts.js';

let cache = {};   // per locale: { at, rows }; the CDN caches the response too

export async function interviewRows(locale) {
  const hit = cache[locale];
  if (hit && Date.now() - hit.at < 600000) return hit.rows;
  const bases = await sb('expert_transcripts?status=eq.published&select=id,slug,market,industry,published_at,price,thumb_url&limit=1000');
  const trs = [];
  for (const l of locale === 'en' ? ['en'] : [locale, 'en']) {
    trs.push(...await sb(`expert_transcript_translations?status=eq.published&locale=eq.${l}&select=transcript_id,locale,title,blurb&limit=1000`));
  }
  const byId = new Map();   // requested locale is read first, so it wins
  trs.forEach(t => { if (!byId.has(t.transcript_id)) byId.set(t.transcript_id, t); });
  const rows = bases.filter(b => byId.has(b.id)).map(b => {
    const t = byId.get(b.id);
    return {
      interview: true, product: 'interview',
      code: null, slug: b.slug, country: b.market, industry: b.industry, sector: null,
      year: b.published_at ? Number(b.published_at.slice(0, 4)) : null,
      pages: null, price: b.price, stage: null, analysis: null, type: null,
      published_at: b.published_at, cover: null, thumb: b.thumb_url || null,
      title: t.title, hook: null, excerpt: t.blurb, locale: t.locale, hasTranslation: true
    };
  });
  cache[locale] = { at: Date.now(), rows };
  return rows;
}

// f: { country, industry, sector, year, stage, analysis, type, q } (lowercase strings, '' = no filter)
export function filterInterviews(rows, f) {
  if (f.sector || f.stage || f.analysis || f.type) return [];
  const term = (f.q || '').toLowerCase();
  return rows.filter(r =>
    (!f.country || String(r.country || '').toLowerCase() === f.country) &&
    (!f.industry || String(r.industry || '').toLowerCase().includes(f.industry)) &&
    (!f.year || String(r.year) === f.year) &&
    (!term || [r.title, r.excerpt, r.industry, r.country].join(' ').toLowerCase().includes(term))
  );
}

const DAY = r => (r.published_at ? Date.parse(r.published_at) : 0);
export const COMPARE = {
  'recent':     (a, b) => DAY(b) - DAY(a),
  'oldest':     (a, b) => DAY(a) - DAY(b),
  'price-asc':  (a, b) => Number(a.price) - Number(b.price),
  'price-desc': (a, b) => Number(b.price) - Number(a.price)
};
