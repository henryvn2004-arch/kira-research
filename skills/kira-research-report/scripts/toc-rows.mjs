// Contents-page rows for build-publish-sql.mjs: every 60px / 1fr / 80px grid row = number / bold title / page ref.
// Whitespace- and quote-tolerant: the writer may emit `display: grid; grid-template-columns: 60px 1fr 80px`
// or the compact `display:grid;grid-template-columns:60px 1fr 80px`.
const ROW_OPEN = /<div\b[^>]*\bstyle\s*=\s*["'][^"'>]*?display\s*:\s*grid\b[^"'>]*?grid-template-columns\s*:\s*60px\s+1fr\s+80px/i;
const ROW_START = new RegExp('(?=' + ROW_OPEN.source + ')', 'i');
const MONO = /<div\b[^>]*\bclass\s*=\s*["'][^"']*\bmono\b[^"']*["'][^>]*>([^<]*)<\/div>/gi;
const NAME = /<div\b[^>]*\bstyle\s*=[^>]*font-family[^>]*>([\s\S]*?)<\/div>/i;

// textFn turns an HTML fragment into plain text (passed in so this file stays free of the script's top-level code).
export function tocRows(pageHtml, textFn) {
  const out = [];
  for (const row of pageHtml.split(ROW_START)) {
    if (!ROW_OPEN.test(row)) continue;   // text before the first row
    const mono = [...row.matchAll(MONO)].map(m => textFn(m[1]));
    const name = (row.match(NAME) || [])[1];
    if (mono.length >= 2 && name) out.push({ num: mono[0], name: textFn(name), pages: mono[mono.length - 1] });
  }
  return out;
}
