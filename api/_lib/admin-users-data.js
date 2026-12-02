// ============================================================
// KIRA RESEARCH — api/_lib/admin-users-data.js
// Read-only account data for the admin Users page and the dashboard: every auth.users account joined with its
// purchases (reports, transcripts, company lists). Accounts are scanned through the GoTrue admin API (it has no
// server-side filter), then filtered / sorted / paged here; the scan is cached 60 s per warm instance.
// Scan cap = MAX_PAGES x 1000 accounts; `truncated` says when it was hit.
// ============================================================
const MAX_PAGES = 10;
const TTL_MS = 60 * 1000;
let cache = { at: 0, value: null };

function h() {
  const k = process.env.SUPABASE_SERVICE_KEY;
  return { apikey: k, Authorization: `Bearer ${k}` };
}

/** Rows of a PostgREST query; [] on any error (a table not migrated yet must not break the page). */
export async function rows(path, fallbackPath) {
  for (const p of [path, fallbackPath]) {
    if (!p) continue;
    try {
      const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${p}`, { headers: h() });
      if (r.ok) { const j = await r.json(); return Array.isArray(j) ? j : []; }
    } catch (_) { /* try the fallback */ }
  }
  return [];
}

export function providerOf(u) {
  const list = (u.app_metadata && u.app_metadata.providers) || [];
  const p = (u.app_metadata && u.app_metadata.provider) || list[0] || 'email';
  return list.length > 1 ? list.join('+') : p;
}

/** "google ads" / "utm_source · utm_campaign" / null from an attribution jsonb. */
export function sourceOf(a) {
  if (!a || typeof a !== 'object') return null;
  const camp = a.utm_campaign ? ` · ${String(a.utm_campaign).slice(0, 40)}` : '';
  if (a.gclid) return 'google ads' + camp;
  if (a.utm_source) return String(a.utm_source).slice(0, 30) + (a.utm_medium ? '/' + String(a.utm_medium).slice(0, 20) : '') + camp;
  return null;
}

async function scanAccounts() {
  const out = [];
  let truncated = false;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers: h() });
    if (!r.ok) throw new Error(`auth admin users ${r.status}`);
    const data = await r.json().catch(() => ({}));
    const users = data.users || [];
    out.push(...users);
    if (users.length < 1000) return { users: out, truncated };
    if (page === MAX_PAGES) truncated = true;
  }
  return { users: out, truncated };
}

function blank(u) {
  return {
    id: u.id, email: u.email || null, created_at: u.created_at || null, last_sign_in_at: u.last_sign_in_at || null,
    provider: providerOf(u), reports: 0, transcripts: 0, lists: 0, purchase_count: 0, refunded_count: 0,
    total_spend: 0, currency: 'USD', locales_bought: [], first_purchase_at: null, last_purchase_at: null,
    guest: false, source: null, _loc: new Set()
  };
}

/** Every account with its purchase aggregates. Cached. */
export async function loadAccounts() {
  if (cache.value && Date.now() - cache.at < TTL_MS) return cache.value;
  const [{ users, truncated }, rep, tr, li] = await Promise.all([
    scanAccounts(),
    rows('purchases?select=user_id,amount,currency,locale,status,created_at,guest,attribution&user_id=not.is.null&limit=20000',
         'purchases?select=user_id,amount,currency,locale,status,created_at&user_id=not.is.null&limit=20000'),
    rows('transcript_purchases?select=user_id,amount,currency,status,created_at,guest,attribution&limit=20000',
         'transcript_purchases?select=user_id,amount,currency,status,created_at&limit=20000'),
    rows('list_purchases?select=user_id,amount,currency,status,created_at,guest,attribution&limit=20000',
         'list_purchases?select=user_id,amount,currency,status,created_at&limit=20000')
  ]);
  const byId = new Map(users.map(u => [u.id, blank(u)]));
  const add = (list, kind) => {
    for (const p of list) {
      const a = byId.get(p.user_id);
      if (!a) continue;
      if (p.status === 'completed') {
        a[kind]++; a.purchase_count++;
        a.total_spend += parseFloat(p.amount) || 0;
        if (p.currency) a.currency = p.currency;
      } else if (p.status === 'refunded') a.refunded_count++;
      else continue;
      if (kind === 'reports' && p.locale) a._loc.add(p.locale);
      if (p.guest) a.guest = true;
      if (!a.first_purchase_at || p.created_at < a.first_purchase_at) { a.first_purchase_at = p.created_at; a.source = sourceOf(p.attribution) || a.source; }
      if (!a.last_purchase_at || p.created_at > a.last_purchase_at) a.last_purchase_at = p.created_at;
    }
  };
  add(rep, 'reports'); add(tr, 'transcripts'); add(li, 'lists');
  const accounts = [...byId.values()].map(a => {
    a.total_spend = Math.round(a.total_spend * 100) / 100;
    a.locales_bought = [...a._loc].sort();
    delete a._loc;
    return a;
  });
  cache = { at: Date.now(), value: { accounts, truncated } };
  return cache.value;
}

export function resetCache() { cache = { at: 0, value: null }; }

const DAY = 864e5;
export const isBuyer = a => a.purchase_count > 0;
export const signedInWithin = (a, days, now = Date.now()) => !!a.last_sign_in_at && now - Date.parse(a.last_sign_in_at) <= days * DAY;

const SORTS = {
  created: a => a.created_at || '',
  last_sign_in: a => a.last_sign_in_at || '',
  spend: a => a.total_spend,
  last_purchase: a => a.last_purchase_at || ''
};
export const FILTERS = new Set(['all', 'buyers', 'nonbuyers', 'active30']);

/** Filter + sort + page. Pure, so it is unit-tested. */
export function listAccounts(accounts, { q = '', filter = 'all', sort = 'created', dir = 'desc', page = 1, perPage = 25 } = {}, now = Date.now()) {
  const needle = String(q).trim().toLowerCase();
  let out = accounts;
  if (needle) out = out.filter(a => (a.email || '').toLowerCase().includes(needle));
  if (filter === 'buyers') out = out.filter(isBuyer);
  else if (filter === 'nonbuyers') out = out.filter(a => !isBuyer(a));
  else if (filter === 'active30') out = out.filter(a => signedInWithin(a, 30, now));
  const key = SORTS[sort] || SORTS.created, sign = dir === 'asc' ? 1 : -1;
  out = [...out].sort((a, b) => { const x = key(a), y = key(b); return x < y ? -sign : x > y ? sign : 0; });
  const per = Math.min(Math.max(parseInt(perPage, 10) || 25, 1), 100);
  const total = out.length, pages = Math.max(1, Math.ceil(total / per));
  const p = Math.min(Math.max(parseInt(page, 10) || 1, 1), pages);
  return { users: out.slice((p - 1) * per, p * per), total, page: p, per_page: per, pages };
}

/** Dashboard numbers: new accounts and revenue over 7 / 30 days, accounts at risk. */
export function summarise(accounts, purchases, now = Date.now()) {
  const since = d => new Date(now - d * DAY).toISOString();
  const newN = d => accounts.filter(a => a.created_at && a.created_at >= since(d)).length;
  const rev = d => Math.round(purchases.filter(p => p.status === 'completed' && p.created_at >= since(d))
    .reduce((s, p) => s + (parseFloat(p.amount) || 0), 0) * 100) / 100;
  // at risk = signed up more than 7 days ago, never bought, and has signed in during the last 30 days
  const risk = accounts.filter(a => !isBuyer(a) && a.created_at && a.created_at < since(7) && signedInWithin(a, 30, now))
    .sort((x, y) => (y.last_sign_in_at || '').localeCompare(x.last_sign_in_at || ''));
  return { accounts_total: accounts.length, new_7d: newN(7), new_30d: newN(30), revenue_7d: rev(7), revenue_30d: rev(30), at_risk: risk.length, at_risk_sample: risk.slice(0, 5) };
}

/** Escape a value for a PostgREST ilike filter (exact, case-insensitive email match). */
export function ilikeEmail(email) {
  return encodeURIComponent(String(email).replace(/[*]/g, '').replace(/[\\%_]/g, c => '\\' + c));
}
