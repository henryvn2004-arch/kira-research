// ============================================================
// KIRA RESEARCH — api/_lib/pack.js
// Market Pack (owner 2026-12-15, workplan item 7): one library report + the company list (Excel) of the same market.
// The pairing is the report's join key (living_reports.market_map_country / market_map_segment, migration 077), so a
// report without that key, or whose map has no segment definition (the list could not be built), has no pack.
// Price: api/_lib/pricing.js packPrice (80% of report + list). Sold by api/pack-buy.js, shown by api/library-report.js.
// ============================================================
import { getConfig } from './config.js';
import { listPrice, packPrice, REPORT_PRICE_DEFAULT } from './pricing.js';
import { sb } from './lists.js';

export const isReportSlug = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]+$/.test(s);

/** The pack is on sale only with its own switch, report and list checkout on, and PayPal as the provider. */
export async function packOpen() {
  const [pack, rep, list, provider] = await Promise.all([
    getConfig('checkout.pack_enabled'), getConfig('checkout.single_report_enabled'), getConfig('checkout.list_enabled'), getConfig('checkout.provider'),
  ]);
  return !!(pack && rep && list && provider !== 'paddle');
}

/**
 * The pack of one published report, or null.
 * → { report: { id, slug, price, currency }, map: { id, slug, title, n_companies }, reportPrice, listPrice, price }
 * `report` may be passed in (a living_reports row with id, slug, price, currency, market_map_country, market_map_segment)
 * to save a read.
 */
export async function packFor(slug, { report = null } = {}) {
  if (!isReportSlug(slug)) return null;
  let r = report;
  if (!r) {
    const rows = await sb(`living_reports?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=id,slug,price,currency,market_map_country,market_map_segment&limit=1`);
    r = rows && rows[0];
  }
  if (!r || !r.market_map_country || !r.market_map_segment) return null;
  const mapSlug = `${r.market_map_country}/${r.market_map_segment}`;
  const maps = await sb(`market_maps?slug=eq.${encodeURIComponent(mapSlug)}&status=eq.published&select=id,slug,title,n_companies,definition:stats->meta->definition&limit=1`);
  const m = maps && maps[0];
  if (!m || !m.definition || !(Number(m.n_companies) > 0)) return null;
  const rp = Number(r.price) > 0 ? Number(r.price) : REPORT_PRICE_DEFAULT;
  const lp = listPrice(m.n_companies);
  const price = packPrice(rp, lp);
  if (!price) return null;
  return {
    report: { id: r.id, slug: r.slug, price: rp, currency: r.currency || 'USD' },
    map: { id: m.id, slug: m.slug, title: m.title, n_companies: Number(m.n_companies) },
    reportPrice: rp, listPrice: lp, price,
  };
}
