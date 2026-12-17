// ============================================================
// KIRA RESEARCH — api/_lib/geo-offer.js
// The paid product behind a key-facts page (api/geo.js): the published report. (The market-map company list is no longer offered, 2026-12-17.)
// A price is returned only while the checkout switch is on (checkout.single_report_enabled); with the switch off the price is null and the page says "request". Prices come from the
// DB row (report) and api/_lib/pricing.js, never hard-coded here.
// ============================================================
import { getConfig } from './config.js';
import { REPORT_PRICE_DEFAULT } from './pricing.js';
import { sb } from './lists.js';

const safe = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(s);

/**
 * repSlugs = published report slugs of the hub, in page order. → { report: { slug, price|null }, map: null } | null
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
  const repOn = await cfg('checkout.single_report_enabled');
  const out = { report: { slug: r.slug, price: repOn ? (Number(r.price) > 0 ? Number(r.price) : REPORT_PRICE_DEFAULT) : null }, map: null };
  return out;
}
