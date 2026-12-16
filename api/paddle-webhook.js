// ============================================================
// KIRA RESEARCH — api/paddle-webhook.js
// Paddle Billing webhook. The ONLY place a Paddle payment is fulfilled (never from the browser).
//
// POST /api/paddle-webhook   signed: header Paddle-Signature "ts=...;h1=..." (HMAC-SHA256 of "<ts>:<raw body>")
//   Events subscribed (notification destination, see project des/paddle-owner-steps-chrome.md):
//     transaction.completed  paid and processed by Paddle -> record the purchase, create the account, send the receipt
//     adjustment.created, adjustment.updated   an approved full refund -> purchase status 'refunded'
//
// The Paddle account is shared with bizdirectasia.com: events whose custom_data.site is not 'kira' are
// acknowledged (200) and ignored. Adjustment events carry no custom_data; they only touch rows whose
// paypal_order_id equals the transaction id, which exist in our tables only for our own sales.
//
// Responses: 405 not POST · 400 bad/old signature · 503 secret not configured · 200 handled or ignored
//            · 500 a real failure (Paddle retries with backoff).
// ============================================================
import { paddleAccount, verifySignature } from './_lib/paddle.js';
import { fulfilTransaction, markRefunded } from './_lib/paddle-orders.js';

// The signature covers the exact bytes Paddle sent: the body must not be parsed first.
export const config = { api: { bodyParser: false } };

async function readRaw(req) {
  const chunks = []; let bytes = 0;
  for await (const c of req) {
    bytes += c.length;
    if (bytes > 1_000_000) throw new Error('too_large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Pure router, exported for tests: (verified event) -> result object. */
export async function handleEvent(evt, deps) {
  const type = evt && evt.event_type;
  if (type === 'transaction.completed') return fulfilTransaction(evt.data, deps);
  if (type === 'adjustment.created' || type === 'adjustment.updated') return markRefunded(evt.data, deps);
  return { result: 'ignored', reason: 'event_type' };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  const acct = paddleAccount();
  if (!acct.webhookSecret) return res.status(503).json({ error: 'webhook_not_configured' });

  let raw;
  try { raw = await readRaw(req); } catch (_e) { return res.status(400).json({ error: 'bad_body' }); }
  const v = verifySignature(req.headers['paddle-signature'], raw, acct.webhookSecret);
  if (!v.ok) return res.status(400).json({ error: 'bad_signature', reason: v.reason });

  let evt;
  try { evt = JSON.parse(raw); } catch (_e) { return res.status(400).json({ error: 'bad_json' }); }
  try {
    const out = await handleEvent(evt);
    if (out.result === 'rejected') console.error('[paddle-webhook] rejected', evt.event_id, out.reason);
    return res.status(200).json({ ok: true, ...out });
  } catch (err) {
    console.error('[paddle-webhook] failed, Paddle will retry:', evt && evt.event_id, err.message);
    return res.status(500).json({ error: 'server_error' });
  }
}
