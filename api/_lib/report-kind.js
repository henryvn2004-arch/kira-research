// Report kind shown in the library: "Snapshot" (S) or "Deep report" (D).
// Every published row has report_type = 'D', so the kind comes from the page count.
// Real distribution (2026-12-21, 264 published): June-July 2026 reports are 10-29 pages,
// Oct-Dec 2026 reports 30-118 pages, with a gap between 29 and 33. Threshold = 30.
export const SNAPSHOT_MAX_PAGES = 29;

export function kindOf(pages, reportType) {
  const n = Number(pages);
  if (n > 0) return n <= SNAPSHOT_MAX_PAGES ? 'S' : 'D';
  return reportType || null;
}
