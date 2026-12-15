// ============================================================
// KIRA RESEARCH — api/_lib/paddle.js
// Paddle Billing (merchant of record) helper: account/credentials, API call, webhook signature check,
// and the pure builder of the (non-catalog) transaction body. Used by the *-buy endpoints and
// api/paddle-webhook.js. Subscriptions stay on PayPal.
//
// Credentials sit behind ONE function, paddleAccount(), so a second Paddle account (Singapore company)
// is a config change: PADDLE_ACCOUNT=sg selects the PADDLE_SG_* variables instead of PADDLE_*.
//   PADDLE_ENV            sandbox (default) | live
//   PADDLE_API_KEY        server key            (PADDLE_SG_API_KEY)
//   PADDLE_CLIENT_TOKEN   public key for Paddle.js (PADDLE_SG_CLIENT_TOKEN)
//   PADDLE_WEBHOOK_SECRET notification destination secret (PADDLE_SG_WEBHOOK_SECRET)
//   PADDLE_TAX_CATEGORY   optional, default 'standard' (must be approved on the account)
//   PADDLE_TAX_MODE       optional: account_setting (default) | internal | external | location
// ============================================================
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SITE = 'kira';
export const SIGNATURE_TOLERANCE_S = 300;   // Paddle's SDKs default to 5 s; 5 min tolerates clock drift and retries are re-signed

/** { apiKey, clientToken, webhookSecret, env, base }. Reads process.env on each call (tests can set it). */
export function paddleAccount(envObj = process.env) {
  const pfx = String(envObj.PADDLE_ACCOUNT || '').toLowerCase() === 'sg' ? 'PADDLE_SG_' : 'PADDLE_';
  const env = String(envObj.PADDLE_ENV || '').toLowerCase() === 'live' ? 'live' : 'sandbox';
  return {
    apiKey: envObj[pfx + 'API_KEY'] || '',
    clientToken: envObj[pfx + 'CLIENT_TOKEN'] || '',
    webhookSecret: envObj[pfx + 'WEBHOOK_SECRET'] || '',
    env,
    base: env === 'live' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com'
  };
}

export function paddleConfigured(acct = paddleAccount()) { return !!(acct.apiKey && acct.clientToken); }

/** Paddle(path, method, body) -> data (the `data` member). Throws Error with .status/.body on an API error. */
export async function paddle(path, method = 'GET', body = null, { acct = paddleAccount(), fetchImpl = fetch } = {}) {
  const res = await fetchImpl(`${acct.base}${path}`, {
    method,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${acct.apiKey}`, 'Content-Type': 'application/json', 'Paddle-Version': '1' },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch (_e) { json = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`Paddle ${method} ${path} -> ${res.status}`);
    err.status = res.status; err.body = json;
    throw err;
  }
  return json.data !== undefined ? json.data : json;
}

/**
 * Verify the Paddle-Signature header ("ts=...;h1=...", h1 may repeat during secret rotation).
 * Signed payload = `${ts}:${rawBody}`, HMAC-SHA256 hex with the destination secret. → { ok } or { ok:false, reason }.
 */
export function verifySignature(header, rawBody, secret, { now = Date.now(), toleranceS = SIGNATURE_TOLERANCE_S } = {}) {
  if (!secret) return { ok: false, reason: 'no_secret' };
  let ts = null; const sigs = [];
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 'ts') ts = v; else if (k === 'h1') sigs.push(v);
  }
  if (!ts || !/^\d+$/.test(ts) || !sigs.length) return { ok: false, reason: 'malformed' };
  if (Math.abs(now / 1000 - Number(ts)) > toleranceS) return { ok: false, reason: 'stale' };
  const want = createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest();
  for (const s of sigs) {
    const got = Buffer.from(s, 'hex');
    if (got.length === want.length && timingSafeEqual(got, want)) return { ok: true };
  }
  return { ok: false, reason: 'mismatch' };
}

export const LICENCE_LABEL = { single: 'single-user licence', team: 'team licence', company: 'company-wide licence' };

const cents = (usd) => String(Math.round(Number(usd) * 100));

/**
 * Pure: the POST /transactions body for ONE item at a server-decided price (non-catalog price + product).
 * custom_data carries everything the webhook needs; `site` lets a shared account tell our events from
 * bizdirectasia.com's. owner = signed-in user id, or the guest nonce (guest:true).
 */
export function buildTransactionBody({ kind, item, locale = 'en', licence = 'single', amountUsd, title, owner, guest = false, waiver = true, purchaseRef = null, env = process.env }) {
  const label = LICENCE_LABEL[licence] || LICENCE_LABEL.single;
  const clean = String(title || item || 'KIRA RESEARCH').replace(/\s+/g, ' ').trim();
  const kindName = { report: 'Report', transcript: 'Expert transcript', list: 'Company list' }[kind] || 'Research';
  const name = `${clean}`.slice(0, 150 - label.length - 3) + ` (${label})`;
  return {
    collection_mode: 'automatic',
    items: [{
      quantity: 1,
      price: {
        description: `KIRA RESEARCH ${kindName}: ${item} (${locale}, ${licence})`.slice(0, 500),
        name,
        tax_mode: env.PADDLE_TAX_MODE || 'account_setting',
        unit_price: { amount: cents(amountUsd), currency_code: 'USD' },
        product: { name: name.slice(0, 200), description: `${kindName} from KIRA RESEARCH`, tax_category: env.PADDLE_TAX_CATEGORY || 'standard' }
      }
    }],
    custom_data: { site: SITE, kind, item, locale, licence, owner, guest: !!guest, waiver: !!waiver, ...(purchaseRef ? { ref: purchaseRef } : {}) }
  };
}

/** The data the browser needs to open Paddle.js. */
export function checkoutHandoff(txnId, acct = paddleAccount()) {
  return { provider: 'paddle', transactionId: txnId, clientToken: acct.clientToken, env: acct.env };
}

/** True when a webhook/transaction object belongs to this site (a shared account also carries other sites' events). */
export function isOurs(customData) {
  return !!customData && typeof customData === 'object' && customData.site === SITE;
}

/** Create the Paddle transaction for a server-priced item. Returns the transaction entity. */
export async function createTransaction(args, opts = {}) {
  const body = buildTransactionBody(args);
  return paddle('/transactions', 'POST', body, opts);
}
