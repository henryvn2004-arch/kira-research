// ============================================================
// KIRA RESEARCH — api/_lib/trap.js
// Honeypot link for crude scrapers. Server-rendered content pages carry one hidden link to /_t/k7q2x9: no text, off-screen,
// aria-hidden, tabindex -1, so readers and screen readers never reach it. robots.txt disallows /_t/ and the path is in no sitemap,
// so search engines that obey robots never follow it; a scraper that follows every link does, and a Vercel Firewall rule
// (path prefix /_t/ -> deny 1 hour, set in the dashboard) then blocks that IP. The route itself is api/trap.js (404, no database).
// ============================================================
export const TRAP_HREF = '/_t/k7q2x9';
export const TRAP_HTML = `<a href="${TRAP_HREF}" rel="nofollow" aria-hidden="true" tabindex="-1" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden"></a>`;

// Put the link just before the last </body>. Leaves any non-HTML string, or one that already has the link, as it is.
export function withTrap(html) {
  if (typeof html !== 'string' || html.includes(TRAP_HREF)) return html;
  const i = html.lastIndexOf('</body>');
  return i < 0 ? html : html.slice(0, i) + TRAP_HTML + html.slice(i);
}
