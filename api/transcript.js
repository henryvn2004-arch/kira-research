// ============================================================
// KIRA RESEARCH — api/transcript.js
//   GET /api/transcript?slug=X&locale=Y
//   → meta + summary + the free opening of the dialogue (FREE_SHARE of it), the full
//     table of contents with locked flags, and the sources cited in the free part.
// Locked turns never leave the server; /api/transcript-content serves them.
// ============================================================
import { SLUG_RE, pickLocale, loadTranscript, meta, splitFree, sourcesFor, relatedReports, RELATED_LABEL } from './_lib/transcripts.js';
import { getConfig } from './_lib/config.js';
import { transcriptPriceOf, SUBSCRIPTION_MONTH_PRICE } from './_lib/pricing.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const url = new URL(req.url, `https://${req.headers.host || 'x'}`);
  const slug = url.searchParams.get('slug') || '';
  if (!SLUG_RE.test(slug)) { res.status(400).json({ error: 'bad_slug' }); return; }
  try {
    const found = await loadTranscript(slug, pickLocale(url));
    if (!found) { res.status(404).json({ error: 'not_found' }); return; }
    const { free, toc, lockedTurns, totalTurns } = await splitFree(found.tr.sections || []);
    const texts = (found.tr.summary || []).concat(free.flatMap((s) => s.turns.map((t) => t.text)));
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    res.status(200).json({
      ...meta(found),
      related: await relatedReports(found.base, pickLocale(url)).then((href) => (href ? { href, label: RELATED_LABEL[pickLocale(url)] } : null)),
      sections: free,
      toc,
      lockedTurns,
      totalTurns,
      purchase: { enabled: await getConfig('checkout.transcript_enabled'), price: transcriptPriceOf(found.base) },
      subscription: { enabled: await getConfig('checkout.subscription_enabled'), price: SUBSCRIPTION_MONTH_PRICE },
      sources: sourcesFor(found.tr.sources, texts),
      sourceCounts: {
        public: Object.keys(found.tr.sources || {}).filter((k) => k[0] === 'N').length,
        field: Object.keys(found.tr.sources || {}).filter((k) => k[0] === 'F').length,
      },
    });
  } catch (err) {
    console.error('[transcript] error:', err.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'server_error' });
  }
}
