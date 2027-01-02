// ============================================================
// KIRA RESEARCH — api/library-suggest.js
//   GET /api/library-suggest?q=cof&locale=en
// The suggestion box of the library search: products, brands and markets whose name matches what has been typed, in any of the
// five languages, each with the number of results a click shows (library_suggest(), migration 095). Up to 40: the page shows the
// first 8 and narrows the rest down by itself while the reader types on.
//   { items: [{ t: 'product'|'brand'|'country', key, label, n, country }] }   key and country are the values of the list's filters
// ============================================================
import { rpc } from './_lib/library-db.js';
import { industryLabel } from './_lib/industry-i18n.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const g = new URL(req.url, `https://${req.headers.host || 'x'}`).searchParams;
  const locale = ['ja', 'ko', 'zh', 'tw'].includes(g.get('locale')) ? g.get('locale') : 'en';
  const q = (g.get('q') || '').trim().slice(0, 60);
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  try {
    const items = q ? await rpc('library_suggest', { q, loc: locale, lim: 40 }) : [];
    res.status(200).json({ items: items.map((i) => ({ ...i, label: (i.t === 'product' && industryLabel(i.key, locale)) || i.label || null })) });
  } catch (err) {
    console.error('[library-suggest] error:', err.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'server_error' });
  }
}
