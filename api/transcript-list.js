// ============================================================
// KIRA RESEARCH — api/transcript-list.js
//   GET /api/transcript-list?locale=en&page=1&limit=20&sort=recent|oldest&q=&type=&market=&sector=&expert=
//   → { items: [{ slug, interview_type, market, industry, sector (one of the library's 12 sector keys, or 'other'), expert_group, format, published,
//                 title, blurb, expert, expert_type, as_of, length, companies, thumb }],
//       total, page, pages, page_size, facets: { type|market|sector|expert: { <value>: count } } }
// Published transcripts only; each item in the requested locale, else EN. One page is sent, never the whole list. A group's counts
// ignore that group's own choice, so each count is what a click would show; a value with nothing left stays, with 0.
// ============================================================
import { sb, pickLocale } from './_lib/transcripts.js';
import { sectorOfText } from './_lib/sectors.js';
import { pagedAll } from './_lib/paged.js';

const PAGE = 20, KEEP = 300000;   // rows a page; how long the catalog stays in memory (ms)
const GROUPS = { type: 'interview_type', market: 'market', sector: 'sector', expert: 'expert_group' };

const kept = new Map();   // locale → { at, items }: every published transcript, newest first
async function catalog(locale) {
  const hit = kept.get(locale);
  if (hit && Date.now() - hit.at < KEEP) return hit.items;
  const [bases, trs] = await Promise.all([
    pagedAll(sb, 'expert_transcripts?status=eq.published&select=id,slug,interview_type,market,industry,expert_group,format,published_at,thumb_url', { order: 'published_at.desc,id.desc' }),
    pagedAll(sb, `expert_transcript_translations?status=eq.published&locale=in.(${locale === 'en' ? 'en' : locale + ',en'})` +
      '&select=transcript_id,locale,title,blurb,expert_role,expert_type,as_of,length_label,companies', { order: 'transcript_id,locale' }),
  ]);
  const byId = new Map();
  for (const t of trs) if (!byId.has(t.transcript_id) || t.locale === locale) byId.set(t.transcript_id, t);
  const items = bases.filter((b) => byId.has(b.id)).map((b) => {
    const tr = byId.get(b.id);
    return {
      slug: b.slug, interview_type: b.interview_type, market: b.market, industry: b.industry,
      sector: sectorOfText(b.industry) || 'other',
      expert_group: b.expert_group, format: b.format, published: b.published_at,
      title: tr.title, blurb: tr.blurb, expert: tr.expert_role, expert_type: tr.expert_type,
      as_of: tr.as_of, length: tr.length_label, companies: tr.companies || [], locale: tr.locale,
      thumb: b.thumb_url || null,
    };
  });
  kept.set(locale, { at: Date.now(), items });
  return items;
}

const textOf = (it) => [it.title, it.interview_type, it.market, it.industry, it.expert, it.blurb, ...it.companies].join(' ').toLowerCase();
const int = (v, def, max) => Math.min(max, Math.max(1, parseInt(v, 10) || def));

export default async function handler(req, res) {
  if (req.method !== 'GET') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const url = new URL(req.url, `https://${req.headers.host || 'x'}`), p = url.searchParams;
  try {
    const all = await catalog(pickLocale(url));
    const words = (p.get('q') || '').slice(0, 60).toLowerCase().split(/\s+/).filter(Boolean);
    const found = words.length ? all.filter((it) => { const text = textOf(it); return words.every((w) => text.includes(w)); }) : all;
    const want = Object.keys(GROUPS).filter((g) => p.get(g));
    const fits = (it, skip) => want.every((g) => g === skip || it[GROUPS[g]] === p.get(g));
    const facets = {};
    for (const [g, field] of Object.entries(GROUPS)) {
      const n = new Map(all.map((it) => [it[field], 0]));
      for (const it of found) if (fits(it, g)) n.set(it[field], n.get(it[field]) + 1);
      facets[g] = Object.fromEntries([...n].filter(([v]) => v));
    }
    const hits = found.filter((it) => fits(it));
    if (p.get('sort') === 'oldest') hits.reverse();
    const size = int(p.get('limit'), PAGE, 50), pages = Math.max(1, Math.ceil(hits.length / size)), page = int(p.get('page'), 1, pages);
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
    res.status(200).json({ items: hits.slice((page - 1) * size, page * size), total: hits.length, page, pages, page_size: size, facets });
  } catch (err) {
    console.error('[transcript-list] error:', err.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'server_error' });
  }
}
