// Company directory (/companies) and Kira Chain (/chain) are off the public site since 2026-12-17 (owner):
// Paddle reads company profiles and company lists as "marketing data". The page files were removed; the APIs
// answer 410 unless COMPANY_PAGES_PUBLIC=1 is set in Vercel (bringing the pages back also needs their HTML
// files restored from git history).
export const companiesOn = () => process.env.COMPANY_PAGES_PUBLIC === '1';

export function goneJson(res) {
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.status(410).json({ error: 'gone' });
}
