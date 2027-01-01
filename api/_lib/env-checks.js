// ============================================================
// KIRA RESEARCH — api/_lib/env-checks.js
// The environment variables the site depends on, and what breaks without them.
// Single source for /api/admin-health (full table) and /api/admin-stats
// ("Needs you today" warnings). Presence only; values are never exposed,
// except PAYPAL_MODE and PADDLE_ENV, which are non-secret switches (sandbox / live).
// ============================================================

// level: critical = site or money breaks · important = a feature silently degrades · optional = nice to have
export const ENV_CHECKS = [
  ['SUPABASE_URL',         'critical',  'Everything: database access'],
  ['SUPABASE_SERVICE_KEY', 'critical',  'Everything: database access'],
  ['ADMIN_EMAILS',         'critical',  'Admin login (nobody can open /en/admin without it)'],
  ['PAYPAL_CLIENT_ID',     'critical',  'Checkout'],
  ['PAYPAL_CLIENT_SECRET', 'critical',  'Checkout'],
  ['PAYPAL_MODE',          'critical',  'Checkout: must read "live" in production', true],
  ['PADDLE_API_KEY',       'important', 'Checkout when the payment provider is Paddle'],
  ['PADDLE_CLIENT_TOKEN',  'important', 'Checkout when the payment provider is Paddle'],
  ['PADDLE_WEBHOOK_SECRET','important', 'Paddle orders are filed by its webhook: without it nothing is delivered'],
  ['PADDLE_ENV',           'important', 'Checkout when the payment provider is Paddle: must read "live" in production', true],
  ['RESEND_API_KEY',       'critical',  'Purchase receipts, lead alerts, "report is ready" emails'],
  ['PDF_RENDER_SECRET',    'critical',  'PDF rendering for every report'],
  ['RESEND_WEBHOOK_SECRET','important', 'Bounce and spam-complaint tracking for our emails (/api/email-webhook)'],
  ['CRON_SECRET',          'critical',  'Required: crons and notify endpoints return 401 without it'],
  ['ANTHROPIC_API_KEY',    'important', 'Search: files product searches under an industry; Studio'],
  ['APP_URL',              'important', 'Links inside emails (falls back to kiraresearch.com)'],
  ['TAVILY_API_KEY',       'optional',  'Company enrichment web search'],
  ['SERPER_API_KEY',       'optional',  'Search provider'],
  ['EXA_API_KEY',          'optional',  'Search provider'],
  ['FIRECRAWL_API_KEY',    'optional',  'Page scraping'],
  ['INNGEST_EVENT_KEY',    'optional',  'Background job queue']
];

// Which settings a provider needs. A PayPal key only counts as critical while PayPal takes the payments, and the
// Paddle keys only while Paddle does (setting checkout.provider, /en/admin/config).
const PAYPAL_KEYS = ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'];
const PADDLE_KEYS = ['PADDLE_API_KEY', 'PADDLE_CLIENT_TOKEN', 'PADDLE_WEBHOOK_SECRET'];

// Problems worth interrupting the owner for: a missing critical setting, or the active payment provider not in live mode.
export function envProblems(env = process.env, provider = 'paypal') {
  const out = [];
  const paddle = provider === 'paddle';
  const needed = ENV_CHECKS.filter(([name, level]) => level === 'critical' && !(paddle && PAYPAL_KEYS.includes(name)) && !(name === 'PAYPAL_MODE' && paddle)).map(([name]) => name)
    .concat(paddle ? PADDLE_KEYS : []);
  const missing = needed.filter(name => !env[name]);
  if (missing.length) out.push({ key: 'env-missing', severity: 'high', label: `Missing critical site settings: ${missing.join(', ')}`, count: missing.length });
  if (paddle) {
    // Same rule as api/_lib/paddle.js: anything but "live" is the sandbox.
    if (String(env.PADDLE_ENV || '').toLowerCase() !== 'live') out.push({ key: 'paddle-env', severity: 'high', label: `Paddle is in "${env.PADDLE_ENV || 'sandbox'}" mode: real customers cannot pay`, count: 1 });
  } else if (env.PAYPAL_MODE && env.PAYPAL_MODE !== 'live') {
    out.push({ key: 'paypal-mode', severity: 'high', label: `PayPal is in "${env.PAYPAL_MODE}" mode: real customers cannot pay`, count: 1 });
  }
  return out;
}
