// ============================================================
// KIRA RESEARCH — api/trap.js
// GET /_t/* (vercel.json rewrite). The honeypot target: a minimal 404, no database, no template, never indexed.
// See api/_lib/trap.js.
// ============================================================
export default function handler(_req, res) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).send('Not found');
}
