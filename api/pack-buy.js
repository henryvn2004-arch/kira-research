// ============================================================
// KIRA RESEARCH — api/pack-buy.js
// PayPal checkout for the Market Pack (owner 2026-12-15, workplan item 7): one library report (one locale) + the
// company list (Excel) of the same market, in one payment. Same shape as api/library-buy.js and api/list-buy.js.
//
//   POST /api/pack-buy?action=create   body { slug (report), locale, licence?, consent }   (Bearer optional: guest checkout)
//       → { approveUrl, orderId, amount, currency, licence, nonce? }
//   POST /api/pack-buy?action=capture  body { orderId, nonce?, attr? }   Bearer OR the guest nonce from create
//       → { ok, purchase: { id, slug, locale }, list: { id, slug, status, downloadUrl? }, guest?: { email (masked), accessToken } }
//
// On sale only while api/_lib/pack.js packOpen() (switch `checkout.pack_enabled`, plus report and list checkout on,
// PayPal as provider). The price comes from the server (api/_lib/pricing.js packPrice). After a verified capture the
// payment is filed as two rows that add up to what was paid: a `purchases` row (the report, its share by price) and a
// `list_purchases` row (the list, the rest), both with the same PayPal order id; the list file is then built as for a
// list bought alone (api/_lib/lists.js finishBuild, which mails the download link).
// ============================================================
import { getConfig } from './_lib/config.js';
import { splitPack } from './_lib/pricing.js';
import { licencePrice, normLicence } from './_lib/licence.js';
import { signGuestToken, maskEmail } from './_lib/guest-access.js';
import { createBuyer, captureBuyer, ensureGuestAccount, payerEmail, guestOrderLimited, cleanAttr } from './_lib/guest-checkout.js';
import { buildCustomId, captureOrder, PAYPAL_BASE } from './_lib/paypal-check.js';
import { recordCheckoutOrder } from './_lib/checkout-orders.js';
import { sendPurchaseReceipt } from './_lib/email.js';
import { sb, finishBuild, linkLive, downloadUrl } from './_lib/lists.js';
import { packOpen, packFor, isReportSlug } from './_lib/pack.js';

const APP_URL = process.env.APP_URL || 'https://kiraresearch.com';
const LOCALES = new Set(['en', 'ja', 'ko', 'zh', 'tw']);

async function getPayPalToken() {
  const res = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(process.env.PAYPAL_CLIENT_ID + ':' + process.env.PAYPAL_CLIENT_SECRET).toString('base64') },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error('PayPal auth failed: ' + res.status);
  return (await res.json()).access_token;
}

const listView = (p) => ({ id: p.id, slug: p.slug, status: p.build_status === 'ready' ? 'ready' : 'pending', ...(linkLive(p) ? { downloadUrl: downloadUrl(p) } : {}) });

// A signed-in buyer who already owns the report (this locale) or the list should buy the other item alone.
async function alreadyOwned(userId, pack, locale) {
  const [rep, list] = await Promise.all([
    sb(`purchases?user_id=eq.${userId}&slug=eq.${encodeURIComponent(pack.report.slug)}&locale=eq.${locale}&status=eq.completed&select=id&limit=1`),
    sb(`list_purchases?user_id=eq.${userId}&map_id=eq.${encodeURIComponent(pack.map.id)}&status=eq.completed&select=id&limit=1`),
  ]);
  return !!((rep && rep[0]) || (list && list[0]));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }

  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); }
  catch (_e) { res.status(400).json({ error: 'invalid_json' }); return; }
  const action = (req.query || {}).action;

  try {
    // ── CREATE ──────────────────────────────────────────
    if (action === 'create') {
      res.status(410).json({ error: 'not_available', message: 'This item is no longer offered.' });
      return;
    }
    if (action === 'create-disabled') {
      const slug = body.slug;
      const locale = LOCALES.has(body.locale) ? body.locale : 'en';
      if (!isReportSlug(slug)) { res.status(400).json({ error: 'bad_slug' }); return; }
      if (!(await packOpen())) {
        res.status((await getConfig('checkout.provider')) === 'paddle' ? 409 : 403).json({ error: 'checkout_closed' }); return;
      }
      const licence = normLicence(body.licence);
      if (body.consent !== true) { res.status(400).json({ error: 'consent_required' }); return; }   // EU/UK withdrawal tick
      const buyer = await createBuyer(req);
      if (buyer.guest && guestOrderLimited(req)) { res.status(429).json({ error: 'too_many_orders' }); return; }

      const pack = await packFor(slug);
      if (!pack) { res.status(404).json({ error: 'pack_not_found' }); return; }
      if (buyer.user && await alreadyOwned(buyer.user.id, pack, locale)) { res.status(409).json({ error: 'already_owned' }); return; }

      const amount = licencePrice(pack.price, licence).toFixed(2);
      const token = await getPayPalToken();
      const orderRes = await fetch(`${PAYPAL_BASE}/v2/checkout/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [{ amount: { currency_code: 'USD', value: amount }, description: `KIRA RESEARCH — Market Pack ${slug} (${locale})`,
            custom_id: buildCustomId('pack', slug, locale, buyer.ownerId, licence, true) }],
          application_context: { brand_name: 'KIRA RESEARCH', landing_page: 'BILLING', user_action: 'PAY_NOW',
            return_url: `${APP_URL}/${locale}/reports/${slug}?paypal=success&pack=1`, cancel_url: `${APP_URL}/${locale}/reports/${slug}?paypal=cancel` },
        }),
      });
      if (!orderRes.ok) throw new Error('paypal_create_failed_' + orderRes.status);
      const order = await orderRes.json();
      const approveUrl = (order.links || []).find((l) => l.rel === 'approve')?.href;
      if (!approveUrl) throw new Error('no_approve_url');
      await recordCheckoutOrder({ buyer, orderId: order.id, kind: 'report', slug, locale, amount });   // signed-in only: abandoned-checkout reminders
      res.status(200).json({ approveUrl, orderId: order.id, amount: Number(amount), currency: 'USD', slug, locale, licence, ...(buyer.guest ? { nonce: buyer.guest.nonce } : {}) });
      return;
    }

    // ── CAPTURE ─────────────────────────────────────────
    if (action === 'capture') {
      const buyer = await captureBuyer(req, body);
      if (!buyer) { res.status(401).json({ error: 'unauthenticated' }); return; }
      const orderId = body.orderId;
      if (!orderId || typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{5,64}$/.test(orderId)) { res.status(400).json({ error: 'bad_order_id' }); return; }

      // A signed-in buyer's order already filed: the same buyer gets it back, anyone else is refused.
      if (buyer.user) {
        const [prior, priorList] = await Promise.all([
          sb(`purchases?paypal_order_id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`),
          sb(`list_purchases?paypal_order_id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`),
        ]);
        if (prior && prior[0]) {
          if (prior[0].user_id !== buyer.user.id) { res.status(409).json({ error: 'order_already_used' }); return; }
          res.status(200).json({ ok: true, purchase: { id: prior[0].id, slug: prior[0].slug, locale: prior[0].locale }, licence: prior[0].licence, ...(priorList && priorList[0] ? { list: listView(priorList[0]) } : {}) });
          return;
        }
      }

      let pack = null;
      const token = await getPayPalToken();
      const cap = await captureOrder({
        token, orderId, kind: 'pack', userId: buyer.ownerId,
        priceFor: async ({ item, licence }) => {
          pack = await packFor(item);
          return pack ? { ...pack, expected: Number(licencePrice(pack.price, licence).toFixed(2)) } : null;
        },
      });
      if (cap.error) { res.status(cap.status).json({ error: cap.error }); return; }
      const slug = cap.parsed.item;
      const locale = LOCALES.has(cap.parsed.locale) ? cap.parsed.locale : 'en';
      const licence = cap.parsed.licence;
      const paid = cap.paid;

      let userId, userEmail, guestEmail = null, signInUrl = null;
      if (buyer.guest) {
        const acct = await ensureGuestAccount(payerEmail(cap.payer), { next: `/${locale}/reports/${slug}`, loc: locale });
        if (acct.error) { console.error('[pack-buy] PAID but no account, order', orderId, acct.error); res.status(500).json({ error: acct.error }); return; }
        userId = acct.userId; userEmail = acct.email; signInUrl = acct.signInUrl; guestEmail = acct.email;
      } else { userId = buyer.user.id; userEmail = buyer.user.email; }

      const share = splitPack(paid, pack.reportPrice, pack.listPrice);
      const now = new Date().toISOString();
      const common = { user_id: userId, paypal_order_id: orderId, status: 'completed', captured_at: now, licence, guest: !!buyer.guest,
        attribution: cleanAttr(body.attr), withdrawal_waiver: !!cap.parsed.waiver };

      // 1. The report.
      let purchase, fresh = false;
      try {
        const ins = await sb('purchases', 'POST', { ...common, slug, locale, report_id: pack.report.id, report_type: 'library_report', amount: share.report, currency: 'USD' });
        purchase = Array.isArray(ins) ? ins[0] : ins; fresh = true;
      } catch (err) {
        const sameOrder = await sb(`purchases?paypal_order_id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`);
        if (sameOrder && sameOrder[0]) {
          if (!buyer.guest && sameOrder[0].user_id !== userId) { res.status(409).json({ error: 'order_already_used' }); return; }
          purchase = sameOrder[0];
        } else {
          const existing = await sb(`purchases?user_id=eq.${userId}&slug=eq.${encodeURIComponent(slug)}&locale=eq.${locale}&status=eq.completed&select=*&limit=1`);
          purchase = existing && existing[0];
          if (!purchase) throw err;
          console.error('[pack-buy] report already owned (guest bought a pack), refund the report share of order', orderId, 'user', userId);
        }
      }

      // 2. The list (its own row; the unique order index on list_purchases makes a retry safe).
      let list, listFresh = false;
      try {
        const ins = await sb('list_purchases', 'POST', { ...common, map_id: pack.map.id, slug: pack.map.slug, n_companies: pack.map.n_companies, amount: share.list, currency: 'USD', locale });
        list = Array.isArray(ins) ? ins[0] : ins; listFresh = true;
      } catch (err) {
        const existing = await sb(`list_purchases?paypal_order_id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`);
        list = existing && existing[0];
        if (!list) { console.error('[pack-buy] PAID, report filed but list not filed, order', orderId, err.message); }
      }

      if (fresh) (async () => {
        let reportTitle = null;
        try {
          const t = await sb(`report_translations?report_id=eq.${pack.report.id}&locale=eq.${locale}&select=title&limit=1`);
          reportTitle = t && t[0] ? t[0].title : null;
        } catch (_e) { /* the receipt falls back to the slug */ }
        return sendPurchaseReceipt({ buyerEmail: userEmail, slug, locale, amount: Number(purchase.amount), currency: 'USD',
          reportTitle: `${reportTitle || slug} (Market Pack)`, licence, signInUrl });
      })().catch((e) => console.error('[pack-buy] receipt threw:', e.message));
      if (listFresh) list = await finishBuild(list, userEmail, `${pack.map.title} (company list, Market Pack)`, { licence });

      res.status(200).json({
        ok: true,
        purchase: { id: purchase.id, slug: purchase.slug, locale: purchase.locale },
        ...(list ? { list: listView(list) } : {}),
        licence, amount: paid,
        order: { id: purchase.id, amount: paid, currency: 'USD' },
        ...(guestEmail ? { guest: { email: maskEmail(guestEmail), accessToken: signGuestToken({ kind: 'report', slug, pid: purchase.id }) } } : {}),
      });
      return;
    }

    res.status(400).json({ error: 'unknown_action' });
  } catch (err) {
    console.error('[pack-buy] error:', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
