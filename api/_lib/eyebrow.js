// The eyebrow above a report title ("TAIWAN · DATA CENTERS & CLOUD · MARKET SCAN") is stored text whose last part was filled from the
// report's stage (explore / enter / expand), so a "Trends & outlook" report said "MARKET SCAN" (QC 2026-12-16). When the last part is
// one of those generic stage labels and the report has a different analysis, show the analysis instead. Everything else is untouched
// (custom eyebrows, translated eyebrows, market overviews, which the stage labels do describe).
const STAGE_LABELS = new Set(['MARKET SCAN', 'MARKET ANALYSIS', 'MARKET ENTRY BRIEF', 'EXPANSION BRIEF']);
const ANALYSIS_EN = {
  competitive_intelligence: 'Competitive landscape', customer_demand: 'Customer insight', distribution_channel: 'Distribution', pricing_landed_cost: 'Pricing',
  product_portfolio: 'Value proposition', market_entry: 'Market entry strategy', partner_search: 'Partner landscape', investment_case: 'Investment analysis',
  m_and_a: 'M&A landscape', regulatory_climate: 'Regulatory landscape', growth_strategy: 'Growth strategy', value_chain: 'Value chain',
  operating_model: 'Operating model', case_studies: 'Case studies', trends_outlook: 'Trends & outlook', ai_impact: 'AI impact',
};
const MATCHES = { market_entry: 'MARKET ENTRY BRIEF' };   // the stage label that already describes this analysis
// Some stored eyebrows end in the year of the title ("INDONESIA · COFFEE · 2026"); it reads as the publication year, so it is left out.
export function fixEyebrow(eyebrow, analysis) {
  if (eyebrow) eyebrow = String(eyebrow).split(' · ').filter((p) => !/^20\d\d年?$/.test(p.trim())).join(' · ');
  if (!eyebrow || !analysis || analysis === 'market_assessment' || !ANALYSIS_EN[analysis]) return eyebrow || null;
  const parts = String(eyebrow).split(' · ');
  const last = parts[parts.length - 1].trim().toUpperCase();
  if (parts.length < 2 || !STAGE_LABELS.has(last) || MATCHES[analysis] === last) return eyebrow;
  parts[parts.length - 1] = ANALYSIS_EN[analysis].toUpperCase();
  return parts.join(' · ');
}
