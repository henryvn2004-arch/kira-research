// Report kind shown in the library: "Snapshot" (S) or "Deep report" (D).
// Every published row has report_type = 'D', so the kind comes from the page count.
// Real distribution (2026-12-21, 264 published): June-July 2026 reports are 10-29 pages,
// Oct-Dec 2026 reports 30-118 pages, with a gap between 29 and 33. Threshold = 30.
export const SNAPSHOT_MAX_PAGES = 29;

// Market reports ('M', migration 091): short code-built reports sold with an Excel file. There can be thousands, so every
// list, count or mail made for the library's own reports leaves them out with this PostgREST condition.
export const NOT_MARKET = 'report_type=not.eq.M';
// The topic a reader sees and filters by. A market report's comes from its address (the same rule as library_market_type() in the
// database): its analysis column holds the nearest analysis of the industry reports, or nothing.
const MARKET_TOPIC = { 'market-structure': 'market_structure', 'distributor-selection-kit': 'distributor_selection', 'route-to-market': 'route_to_market', 'country-of-origin': 'country_of_origin', 'brand-distribution': 'brand_distribution' };
export function topicOf(r) {
  const m = r.report_type === 'M' && /-(market-structure|distributor-selection-kit|route-to-market|country-of-origin|brand-distribution)-\d{4}$/.exec(r.slug || '');
  return (m && MARKET_TOPIC[m[1]]) || r.analysis || null;
}
// The year shown beside a report is the year it was published, never the year in its title (living_reports.year).
export const publishedYear = (r) => new Date(r.published_at || r.created_at || NaN).getUTCFullYear() || null;
export function kindOf(pages, reportType) {
  if (reportType === 'M') return 'M';
  const n = Number(pages);
  if (n > 0) return n <= SNAPSHOT_MAX_PAGES ? 'S' : 'D';
  return reportType || null;
}
