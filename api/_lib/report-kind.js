// Report kind shown in the library: "Snapshot" (S) or "Deep report" (D).
// Every published row has report_type = 'D', so the kind comes from the page count.
// Real distribution (2026-12-21, 264 published): June-July 2026 reports are 10-29 pages,
// Oct-Dec 2026 reports 30-118 pages, with a gap between 29 and 33. Threshold = 30.
export const SNAPSHOT_MAX_PAGES = 29;

// Market reports ('M', migration 091): short code-built reports sold with an Excel file. There can be thousands, so every
// list, count or mail made for the library's own reports leaves them out with this PostgREST condition.
export const NOT_MARKET = 'report_type=not.eq.M';
export function kindOf(pages, reportType) {
  if (reportType === 'M') return 'M';
  const n = Number(pages);
  if (n > 0) return n <= SNAPSHOT_MAX_PAGES ? 'S' : 'D';
  return reportType || null;
}
