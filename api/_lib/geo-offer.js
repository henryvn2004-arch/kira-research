// ============================================================
// KIRA RESEARCH — api/_lib/geo-offer.js
// The paid products behind a key-facts page (api/geo.js): the published report and, when one exists for the same
// country x segment (living_reports.market_map_country / market_map_segment, as api/_lib/pack.js), the market map.
// A price is returned only while that product's checkout switch is on (checkout.single_report_enabled /
// checkout.list_enabled); with the switch off the price is null and the page says "request". Prices come from the
// DB row (report) and api/_lib/pricing.js (list), never hard-coded here.
// ============================================================
import { getConfig } from './config.js';
import { listPrice, REPORT_PRICE_DEFAULT } from './pricing.js';
import { sb } from './lists.js';

const safe = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(s);

/**
 * repSlugs = published report slugs of the hub, in page order. → { report: { slug, price|null }, map: { slug, n, price|null }|null } | null
 * deps (tests): { sb, getConfig }.
 */
export async function keyFactsOffer(repSlugs, deps = {}) {
  const q = deps.sb || sb;
  const cfg = deps.getConfig || getConfig;
  const slugs = (repSlugs || []).filter(safe);
  if (!slugs.length) return null;
  const rows = await q(`living_reports?slug=in.(${slugs.join(',')})&status=eq.published&select=slug,price,market_map_country,market_map_segment`);
  const by = new Map((rows || []).map((r) => [r.slug, r]));
  const r = slugs.map((s) => by.get(s)).find(Boolean);       // first published one, in page order
  if (!r) return null;
  const [repOn, listOn] = await Promise.all([cfg('checkout.single_report_enabled'), cfg('checkout.list_enabled')]);
  const out = { report: { slug: r.slug, price: repOn ? (Number(r.price) > 0 ? Number(r.price) : REPORT_PRICE_DEFAULT) : null }, map: null };
  if (safe(r.market_map_country) && safe(r.market_map_segment)) {
    const slug = `${r.market_map_country}/${r.market_map_segment}`;
    const maps = await q(`market_maps?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=slug,n_companies&limit=1`).catch(() => []);
    const m = maps && maps[0];
    const n = m ? Number(m.n_companies) : 0;
    if (n > 0) out.map = { slug: m.slug, n, price: listOn ? listPrice(n) : null };
  }
  return out;
}
