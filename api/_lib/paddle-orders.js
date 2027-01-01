// ============================================================
// KIRA RESEARCH — api/_lib/paddle-orders.js
// Paddle checkout for the three one-off purchases (report, transcript, company list).
//
//   createPaddleOrder()  server-side price -> Paddle transaction -> { provider:'paddle', transactionId, clientToken, env, ... }
//   fulfilTransaction()  webhook `transaction.completed`: verify, find/create the account, record the purchase, receipt.
//                        Idempotent: the Paddle transaction id is stored in purchases.paypal_order_id (unique), so a
//                        repeated event files nothing twice and sends no second receipt.
//   readPaddleOrder()    browser polling (capture action with a txn_ id): proves the caller owns the transaction and
//                        returns the purchase the webhook filed, or "pending". It NEVER fulfils.
//   markRefunded()       approved full refund -> purchase status 'refunded' (revokes access: every reader checks status).
//
// Prices come only from the database (same rules as the PayPal path); the client sends no price.
// All I/O goes through `deps` so the logic is unit-tested without network.
// ============================================================
import { REPORT_PRICE_DEFAULT, transcriptPriceOf, listPrice } from './pricing.js';
import { licencePrice } from './licence.js';
import { SLUG_RE as LIST_SLUG_RE, finishBuild } from './lists.js';
import { SLUG_RE as TRANSCRIPT_SLUG_RE } from './transcripts.js';
import { sendPurchaseReceipt } from './email.js';
import { createTransaction, paddle, checkoutHandoff, isOurs } from './paddle.js';
import { ensureGuestAccount } from './guest-checkout.js';

const LOCALES = new Set(['en', 'ja', 'ko', 'zh', 'tw']);
const isSlug = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]+$/.test(s);
export const isPaddleOrderId = (id) => typeof id === 'string' && /^txn_[A-Za-z0-9]{10,60}$/.test(id);

async function defaultSb(path, method = 'GET', body = null) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    method, cache: 'no-store',
    headers: { apikey: process.env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}`, 'Content-Type': 'application/json',
      Prefer: method === 'POST' || method === 'PATCH' ? 'return=representation' : '' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

export const defaultDeps = {
  sb: defaultSb,
  createTransaction,
  getTransaction: (id) => paddle(`/transactions/${encodeURIComponent(id)}`),
  customerEmail: async (customerId) => { try { return (await paddle(`/customers/${encodeURIComponent(customerId)}`)).email || ''; } catch (_e) { return ''; } },
  userEmail: async (userId) => {
    try {
      const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users/${userId}`, { cache: 'no-store', headers: { apikey: process.env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}` } });
      return r.ok ? ((await r.json()).email || '') : '';
    } catch (_e) { return ''; }
  },
  ensureGuestAccount,
  sendReceipt: sendPurchaseReceipt,
  finishBuild
};

// Per kind: table, how to look the item up (price from the DB only), and the purchase row.
export const KINDS = {
  report: {
    table: 'purchases', path: (slug, loc) => `/${loc}/reports/${slug}`, slugOk: isSlug,
    async lookup(sb, slug, locale) {
      const rows = await sb(`living_reports?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=id,price&limit=1`);
      const r = rows && rows[0]; if (!r) return null;
      let title = null;
      try { const t = await sb(`report_translations?report_id=eq.${r.id}&locale=eq.${locale}&select=title&limit=1`); title = t && t[0] ? t[0].title : null; } catch (_e) { /* title is cosmetic */ }
      return { id: r.id, title, base: r.price || REPORT_PRICE_DEFAULT };
    },
    row: (c) => ({ user_id: c.userId, slug: c.slug, locale: c.locale, report_id: c.item.id, report_type: 'library_report', amount: c.amount, currency: 'USD',
      paypal_order_id: c.orderId, status: 'completed', captured_at: c.now, licence: c.licence, guest: c.guest, attribution: null, withdrawal_waiver: c.waiver })
  },
  transcript: {
    table: 'transcript_purchases', path: (slug, loc) => `/${loc}/experts/transcripts/${slug}`, slugOk: (s) => TRANSCRIPT_SLUG_RE.test(s),
    async lookup(sb, slug, locale) {
      const rows = await sb(`expert_transcripts?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=id,price&limit=1`);
      const r = rows && rows[0]; if (!r) return null;
      let title = null;
      try { const t = await sb(`expert_transcript_translations?transcript_id=eq.${r.id}&locale=eq.${locale}&select=title&limit=1`); title = t && t[0] ? t[0].title : null; } catch (_e) { /* cosmetic */ }
      return { id: r.id, title, base: transcriptPriceOf(r) };
    },
    row: (c) => ({ user_id: c.userId, transcript_id: c.item.id, slug: c.slug, amount: c.amount, currency: 'USD', paypal_order_id: c.orderId, status: 'completed',
      captured_at: c.now, licence: c.licence, guest: c.guest, attribution: null, withdrawal_waiver: c.waiver, locale: c.locale })
  },
  list: {
    table: 'list_purchases', path: (slug, loc) => `/${loc}/market-maps/${slug}`, slugOk: (s) => LIST_SLUG_RE.test(s),
    async lookup(sb, slug) {
      const rows = await sb(`market_maps?slug=eq.${encodeURIComponent(slug)}&status=eq.published&select=id,title,n_companies,definition:stats->meta->definition&limit=1`);
      const r = rows && rows[0]; if (!r || !r.definition) return null;
      return { id: r.id, title: r.title, nCompanies: r.n_companies, base: listPrice(r.n_companies) };
    },
    row: (c) => ({ user_id: c.userId, map_id: c.item.id, slug: c.slug, n_companies: c.item.nCompanies, amount: c.amount, currency: 'USD', paypal_order_id: c.orderId,
      status: 'completed', captured_at: c.now, licence: c.licence, guest: c.guest, attribution: null, withdrawal_waiver: c.waiver, locale: c.locale })
  }
};

/** Server-side price + title for (kind, slug, locale, licence); null when the item cannot be sold. */
export async function priceItem(kind, slug, locale, licence, deps = defaultDeps) {
  const spec = KINDS[kind];
  if (!spec || !spec.slugOk(slug)) return null;
  const item = await spec.lookup(deps.sb, slug, locale);
  if (!item) return null;
  return { item, amount: Number(licencePrice(item.base, licence).toFixed(2)) };
}

/**
 * Create the Paddle transaction. buyer = createBuyer() result ({user?|guest?, ownerId}).
 * Returns the JSON for the browser, or { status, error }.
 */
export async function createPaddleOrder({ kind, slug, locale, licence, buyer }, deps = defaultDeps) {
  const priced = await priceItem(kind, slug, locale, licence, deps);
  if (!priced) return { status: 404, error: 'item_not_found' };
  const txn = await deps.createTransaction({ kind, item: slug, locale, licence, amountUsd: priced.amount, title: priced.item.title || slug, owner: buyer.ownerId, guest: !!buyer.guest });
  if (!txn || !txn.id) throw new Error('paddle_no_transaction_id');
  return { status: 200, body: { ...(deps.handoff || checkoutHandoff)(txn.id), orderId: txn.id, amount: priced.amount, currency: 'USD', slug, locale, licence, ...(buyer.guest ? { nonce: buyer.guest.nonce } : {}) } };
}

const cd = (txn) => (txn && txn.custom_data && typeof txn.custom_data === 'object' ? txn.custom_data : null);

/**
 * Webhook: fulfil a completed transaction. Never throws for a bad/foreign event (returns a reason); throws only on a
 * real failure worth a Paddle retry (database down, account creation failed).
 * → { result: 'fulfilled' | 'duplicate' | 'ignored' | 'rejected', reason? }
 */
export async function fulfilTransaction(txn, deps = defaultDeps) {
  const data = cd(txn);
  if (!isOurs(data)) return { result: 'ignored', reason: 'other_site' };
  if (!txn.id || txn.status !== 'completed') return { result: 'ignored', reason: 'not_completed' };
  const spec = KINDS[data.kind];
  const locale = LOCALES.has(data.locale) ? data.locale : 'en';
  const licence = data.licence === 'team' || data.licence === 'company' ? data.licence : 'single';
  if (!spec || !spec.slugOk(String(data.item || '')) || !data.owner) return { result: 'rejected', reason: 'bad_custom_data' };
  const slug = data.item;

  // Re-price on the server and compare with what Paddle charged for (our own price, set at create time).
  const priced = await priceItem(data.kind, slug, locale, licence, deps);
  if (!priced) return { result: 'rejected', reason: 'item_not_found' };
  const line = txn.items && txn.items[0] && txn.items[0].price && txn.items[0].price.unit_price;
  const want = String(Math.round(priced.amount * 100));
  if (!line || String(line.amount) !== want || line.currency_code !== 'USD' || (txn.currency_code && txn.currency_code !== 'USD')) {
    console.error('[paddle] REJECTED, price mismatch', txn.id, JSON.stringify(line), 'expected', want);
    return { result: 'rejected', reason: 'amount_mismatch' };
  }

  // Buyer: a guest's account comes from the Paddle customer email; a signed-in buyer is the user id from custom_data.
  const customerEmail = txn.customer_id ? await deps.customerEmail(txn.customer_id) : '';
  let userId, userEmail, signInUrl = null;
  if (data.guest) {
    const acct = await deps.ensureGuestAccount(customerEmail, { next: spec.path(slug, locale), loc: locale });
    if (acct.error) { console.error('[paddle] PAID but no account, txn', txn.id, acct.error); throw new Error(acct.error); }
    userId = acct.userId; userEmail = acct.email; signInUrl = acct.signInUrl;
  } else {
    userId = String(data.owner);
    userEmail = (await deps.userEmail(userId)) || customerEmail;
  }

  const row = spec.row({ userId, slug, locale, item: priced.item, amount: priced.amount, orderId: txn.id, now: new Date().toISOString(), licence, guest: !!data.guest, waiver: !!data.waiver });
  let purchase, fresh = false;
  try {
    const ins = await deps.sb(spec.table, 'POST', row);
    purchase = Array.isArray(ins) ? ins[0] : ins; fresh = true;
  } catch (err) {
    const same = await deps.sb(`${spec.table}?paypal_order_id=eq.${encodeURIComponent(txn.id)}&select=*&limit=1`);
    if (same && same[0]) return { result: 'duplicate' };
    // Same buyer already owns the item through another order: keep that one, flag the double payment for a refund.
    const existing = data.kind === 'list' ? null : await deps.sb(`${spec.table}?user_id=eq.${userId}&slug=eq.${encodeURIComponent(slug)}&status=eq.completed&select=*&limit=1`);
    if (existing && existing[0]) { console.error('[paddle] DOUBLE PURCHASE, refund transaction', txn.id, 'user', userId, 'slug', slug); return { result: 'duplicate', reason: 'already_owned' }; }
    throw err;
  }

  if (fresh) {
    try {
      if (data.kind === 'list') {
        await deps.finishBuild(purchase, userEmail, `${priced.item.title || slug} (company list)`, { licence, signInUrl });
      } else {
        await deps.sendReceipt({ buyerEmail: userEmail, slug, locale, amount: priced.amount, currency: 'USD', reportTitle: priced.item.title || null, kind: data.kind, licence, signInUrl });
      }
    } catch (e) { console.error('[paddle] receipt/build failed (purchase is recorded)', txn.id, e.message); }
  }
  return { result: 'fulfilled', id: purchase && purchase.id };
}

/**
 * Browser polling after Paddle's checkout.completed. buyer = captureBuyer() ({ownerId,...}).
 * → { status:200, kind, row, guestEmail, licence, locale } | { status:202 } (not filed yet) | { status:4xx, error }
 */
export async function readPaddleOrder(kind, buyer, txnId, deps = defaultDeps) {
  let txn;
  try { txn = await deps.getTransaction(txnId); } catch (e) { return e.status === 404 ? { status: 404, error: 'order_not_found' } : { status: 502, error: 'paddle_unreachable' }; }
  const data = cd(txn);
  if (!isOurs(data) || data.kind !== kind) return { status: 400, error: 'bad_custom_id' };
  if (String(data.owner).toLowerCase() !== String(buyer.ownerId).toLowerCase()) return { status: 403, error: 'order_not_yours' };
  if (txn.status !== 'completed') return { status: 202, pending: true };
  const spec = KINDS[kind];
  const rows = await deps.sb(`${spec.table}?paypal_order_id=eq.${encodeURIComponent(txnId)}&select=*&limit=1`);
  if (!rows || !rows[0]) return { status: 202, pending: true };   // the webhook has not filed it yet
  const guestEmail = data.guest && txn.customer_id ? await deps.customerEmail(txn.customer_id) : null;
  return { status: 200, row: rows[0], guestEmail: guestEmail || null, licence: data.licence || 'single' };
}

/** Webhook adjustment.*: an approved FULL refund marks the purchase refunded. → { result } */
export async function markRefunded(adj, deps = defaultDeps) {
  if (!adj || adj.action !== 'refund' || adj.status !== 'approved' || !isPaddleOrderId(adj.transaction_id)) return { result: 'ignored' };
  // A dashboard refund typed as the whole amount still arrives as type 'partial': compare the money.
  let full = adj.type === 'full';
  if (!full) {
    const paid = Number((await deps.getTransaction(adj.transaction_id))?.details?.totals?.grand_total);
    full = paid > 0 && Number(adj.totals?.total) >= paid;
  }
  if (!full) { console.warn('[paddle] partial refund not applied automatically, check by hand', adj.id, adj.transaction_id); return { result: 'partial_logged' }; }
  let n = 0;
  for (const k of Object.values(KINDS)) {
    const upd = await deps.sb(`${k.table}?paypal_order_id=eq.${encodeURIComponent(adj.transaction_id)}&status=eq.completed`, 'PATCH', { status: 'refunded' });
    n += Array.isArray(upd) ? upd.length : 0;
  }
  return { result: n ? 'refunded' : 'no_purchase' };
}

